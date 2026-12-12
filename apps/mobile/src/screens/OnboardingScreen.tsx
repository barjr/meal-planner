import Ionicons from '@expo/vector-icons/Ionicons';
import { DIET_TAGS, formatCents, type DietTag } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Member, PlanResponse, Store } from '../api/types';
import { Chip } from '../components/Chip';
import { FadeIn, GrowBar, staggerDelay } from '../components/motion';
import { Banner, Button } from '../components/ui';
import { loadKrogerSession } from '../state/krogerSession';
import { SignInCancelled, signInToKroger } from '../state/krogerSignIn';
import { isProfileComplete, requestFor, useApp, type Profile } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';
import { DIET_LABELS, STAPLES } from './SetupScreen';

/** Steps after the welcome screen, in order. */
export const STEPS = ['people', 'budget', 'store', 'pantry', 'ready'] as const;
const LAST = STEPS.length;
const BUDGET_PRESETS = [80, 100, 120, 150];
const CAL_STEP = 100;
const MIN_CAL = 500;
const MAX_CAL = 6000;
/** When a step's own content starts entering, after its title and text. */
const CONTENT_DELAY = 120;
/** Gap between a step's title and the text under it. */
const STAGGER_TEXT = 50;

/**
 * First-launch setup: welcome, who's eating, budget, Kroger store, pantry, then a
 * summary that plans the first week. Answers are saved as you go, so closing the app
 * resumes on the same step. Any step can be skipped; the summary says what's missing.
 */
export function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state, api, updateOnboarding, finishOnboarding, skipOnboarding, setPlan } = useApp();
  const { step, draft } = state.onboarding ?? { step: 0, draft: state.profile };

  // Steps slide in from the side you're heading towards: from the right going forward,
  // from the left going back.
  const previous = useRef(step);
  const from: 'left' | 'right' = step < previous.current ? 'left' : 'right';
  useEffect(() => {
    previous.current = step;
  }, [step]);

  const go = (next: number) => updateOnboarding({ step: next });
  const edit = (patch: Partial<Profile>) => updateOnboarding({ draft: { ...draft, ...patch } });

  if (step === 0) {
    return (
      <Welcome
        top={insets.top}
        bottom={insets.bottom}
        onStart={() => go(1)}
        onSkip={() => {
          skipOnboarding();
          router.replace('/week');
        }}
      />
    );
  }

  const name = STEPS[step - 1]!;
  const stepProps = { draft, edit };
  const screens: Record<(typeof STEPS)[number], { title: string; body: string; ui: ReactNode }> = {
    people: {
      title: "Who's eating?",
      body: "Add everyone you're planning for. Each person's daily calories set their portions.",
      ui: <PeopleStep {...stepProps} />,
    },
    budget: {
      title: 'What can you spend each week?',
      body: 'Plans never go over this, and swaps that would are flagged.',
      ui: <BudgetStep {...stepProps} />,
    },
    store: {
      title: 'Pick your Kroger store',
      body: 'Prices come from the store you choose, refreshed daily.',
      ui: <StoreStep {...stepProps} />,
    },
    pantry: {
      title: "Skip what's in your pantry",
      body: "Tap the spices and oils you already have, and we'll leave them off your shopping list.",
      ui: <PantryStep {...stepProps} />,
    },
    ready: {
      title: "You're all set",
      body: "Here's what we'll plan for. Tap a row to change it.",
      ui: <ReadyStep draft={draft} onEdit={go} />,
    },
  };
  const screen = screens[name];
  const canContinue = stepIsValid(name, draft);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => go(step - 1)}
          style={styles.round}
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.stepCount}>
          Step {step} of {LAST}
        </Text>
        {step < LAST ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip to the summary"
            onPress={() => go(LAST)}
            hitSlop={8}
            style={styles.skip}
          >
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        ) : (
          <View style={styles.skip} />
        )}
      </View>
      <View
        style={styles.progress}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: LAST, now: step }}
      >
        {STEPS.map((s, i) => (
          <View key={s} style={styles.progressBar}>
            <GrowBar fill={i < step ? 1 : 0} style={styles.progressDone} />
          </View>
        ))}
      </View>

      {/* Keyed by step, so each step starts at the top and plays its entrance. */}
      <ScrollView
        key={step}
        contentContainerStyle={[styles.content, { paddingBottom: 140 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: space.xs + 2 }}>
          <FadeIn from={from} distance={24}>
            <Text style={styles.title} accessibilityRole="header">
              {screen.title}
            </Text>
          </FadeIn>
          <FadeIn from={from} distance={24} delay={STAGGER_TEXT}>
            <Text style={styles.body}>{screen.body}</Text>
          </FadeIn>
        </View>
        {screen.ui}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {name === 'ready' ? (
          <PlanFirstWeek
            draft={draft}
            onDone={(profile, plan) => {
              finishOnboarding(profile);
              if (plan) setPlan(plan);
              router.replace('/week');
            }}
            plan={(profile) => api.createPlan(requestFor(profile))}
          />
        ) : (
          <Button label="Continue" onPress={() => go(step + 1)} disabled={!canContinue} />
        )}
      </View>
    </View>
  );
}

/** Whether a step's answers are good enough to move on. Skip is always allowed. */
export function stepIsValid(step: (typeof STEPS)[number], draft: Profile): boolean {
  switch (step) {
    case 'people':
      return (
        draft.members.length > 0 &&
        draft.members.every(
          (m) => m.name.trim() && m.dailyCalories >= MIN_CAL && m.dailyCalories <= MAX_CAL,
        )
      );
    case 'budget':
      return draft.budgetCents >= 100;
    case 'store':
      return draft.store !== null;
    default:
      return true;
  }
}

function Welcome({
  top,
  bottom,
  onStart,
  onSkip,
}: {
  top: number;
  bottom: number;
  onStart(): void;
  onSkip(): void;
}) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.welcome,
        { paddingTop: top + space.xxl, paddingBottom: bottom + space.lg },
      ]}
    >
      {/* An illustration of what the app makes, not real data. */}
      <FadeIn distance={20}>
        <View
          style={styles.preview}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.previewTop}>
            <View>
              <Text style={styles.previewLabel}>Budget left</Text>
              <Text style={styles.previewValue}>$14.62</Text>
            </View>
            <Text style={styles.previewPill}>Under budget</Text>
          </View>
          <View style={styles.previewTrack}>
            <GrowBar fill={0.88} delay={250} duration={700} style={styles.previewFill} />
          </View>
          {[
            ['Mon dinner', 'Sheet-pan fajitas'],
            ['Calories planned', '97% of target'],
            ['Shopping list', '31 items'],
          ].map(([k, v], i) => (
            <FadeIn key={k} delay={staggerDelay(i, 300)}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>{k}</Text>
                <Text style={styles.previewRowValue}>{v}</Text>
              </View>
            </FadeIn>
          ))}
        </View>
      </FadeIn>

      <FadeIn delay={150} style={{ gap: space.md }}>
        <Text style={styles.hero} accessibilityRole="header">
          A week of meals that fits your budget
        </Text>
        <Text style={styles.body}>
          Tell us who's eating and what you can spend. We'll plan breakfast, lunch, dinner and
          snacks with live Kroger prices, and build your shopping list.
        </Text>
      </FadeIn>

      <View style={{ flexGrow: 1 }} />

      <FadeIn delay={260} style={{ gap: space.md }}>
        <Button label="Get started" onPress={onStart} />
        <Text style={[text.muted, { textAlign: 'center' }]}>
          Takes about a minute. You can change anything later.
        </Text>
        <Pressable accessibilityRole="button" onPress={onSkip} hitSlop={8} style={styles.later}>
          <Text style={styles.skipText}>Set up later</Text>
        </Pressable>
      </FadeIn>
    </ScrollView>
  );
}

interface StepProps {
  draft: Profile;
  edit(patch: Partial<Profile>): void;
}

function PeopleStep({ draft, edit }: StepProps) {
  const setMember = (i: number, patch: Partial<Member>) =>
    edit({ members: draft.members.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const toggle = (list: DietTag[], tag: DietTag) =>
    list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag];

  return (
    <View style={{ gap: space.md }}>
      {draft.members.map((m, i) => (
        <FadeIn key={i} delay={staggerDelay(i, CONTENT_DELAY)}>
          <View style={styles.card}>
            <View style={styles.memberRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{(m.name.trim()[0] ?? '?').toUpperCase()}</Text>
              </View>
              <TextInput
                accessibilityLabel={`Person ${i + 1} name`}
                placeholder="Name"
                placeholderTextColor={colors.subtle}
                value={m.name}
                onChangeText={(name) => setMember(i, { name })}
                style={styles.nameInput}
              />
              {draft.members.length > 1 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${m.name.trim() || `person ${i + 1}`}`}
                  onPress={() => edit({ members: draft.members.filter((_, j) => j !== i) })}
                  hitSlop={8}
                >
                  <Ionicons name="close-circle" size={22} color={colors.subtle} />
                </Pressable>
              )}
            </View>
            <View style={styles.stepperRow}>
              <Text style={text.muted}>Daily calories</Text>
              <View style={styles.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Fewer calories for ${m.name.trim() || `person ${i + 1}`}`}
                  onPress={() =>
                    setMember(i, { dailyCalories: Math.max(MIN_CAL, m.dailyCalories - CAL_STEP) })
                  }
                  style={styles.stepperButton}
                >
                  <Ionicons name="remove" size={18} color={colors.text} />
                </Pressable>
                <Text
                  style={styles.stepperValue}
                  accessibilityLabel={`${m.dailyCalories} calories a day`}
                >
                  {m.dailyCalories.toLocaleString('en-US')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`More calories for ${m.name.trim() || `person ${i + 1}`}`}
                  onPress={() =>
                    setMember(i, { dailyCalories: Math.min(MAX_CAL, m.dailyCalories + CAL_STEP) })
                  }
                  style={styles.stepperButton}
                >
                  <Ionicons name="add" size={18} color={colors.text} />
                </Pressable>
              </View>
            </View>
            <View style={styles.chips}>
              {DIET_TAGS.map((tag) => (
                <Chip
                  key={tag}
                  label={DIET_LABELS[tag]}
                  selected={m.restrictions.includes(tag)}
                  onPress={() => setMember(i, { restrictions: toggle(m.restrictions, tag) })}
                />
              ))}
            </View>
          </View>
        </FadeIn>
      ))}
      <FadeIn delay={staggerDelay(draft.members.length, CONTENT_DELAY)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add person"
          onPress={() =>
            edit({
              members: [...draft.members, { name: '', dailyCalories: 2000, restrictions: [] }],
            })
          }
          style={styles.addPerson}
        >
          <Text style={styles.addPersonText}>+ Add person</Text>
        </Pressable>
      </FadeIn>
    </View>
  );
}

function BudgetStep({ draft, edit }: StepProps) {
  const [dollars, setDollars] = useState(String(draft.budgetCents / 100));
  const people = Math.max(1, draft.members.length);
  const perDay = draft.budgetCents / people / 7;

  function change(value: string) {
    setDollars(value);
    const n = Number(value);
    edit({ budgetCents: Number.isFinite(n) && value.trim() ? Math.round(n * 100) : 0 });
  }

  return (
    <View style={{ gap: space.md }}>
      <FadeIn delay={CONTENT_DELAY} style={[styles.card, styles.budgetCard]}>
        <Text style={text.overline}>Weekly grocery budget</Text>
        <View style={styles.budgetRow}>
          <Text style={styles.budgetDollar}>$</Text>
          <TextInput
            accessibilityLabel="Weekly budget in dollars"
            keyboardType="decimal-pad"
            value={dollars}
            onChangeText={change}
            // Sized to its digits so the amount stays centered (web inputs default to a wide box).
            style={[styles.budgetInput, { width: Math.max(1, dollars.length) * 34 + 8 }]}
          />
        </View>
        {draft.budgetCents > 0 && (
          <Text style={text.muted}>About {formatCents(Math.round(perDay))} per person per day</Text>
        )}
      </FadeIn>
      <View style={styles.presets}>
        {BUDGET_PRESETS.map((p, i) => {
          const on = draft.budgetCents === p * 100;
          return (
            <FadeIn key={p} delay={staggerDelay(i, CONTENT_DELAY + 80)} style={{ flex: 1 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`$${p} a week`}
                accessibilityState={{ selected: on }}
                onPress={() => change(String(p))}
                style={[styles.preset, on && styles.presetOn]}
              >
                <Text style={[styles.presetText, on && { color: colors.surface }]}>${p}</Text>
              </Pressable>
            </FadeIn>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Rows with a button beside their text stack the button underneath when it would
 * squeeze the text: past this text size, or on a narrow screen once text is enlarged
 * at all (measured in points at 1x text, so 320 points at 1.2x counts as 267).
 */
const STACK_FONT_SCALE = 1.3;
const NARROW_WIDTH = 360;

export function shouldStack(width: number, fontScale: number): boolean {
  return fontScale > STACK_FONT_SCALE || (fontScale > 1 && width / fontScale < NARROW_WIDTH);
}

function useLargeText(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return shouldStack(width, fontScale);
}

function StoreStep({ draft, edit }: StepProps) {
  const { api } = useApp();
  const largeText = useLargeText();
  const [zip, setZip] = useState(draft.zip);
  const [stores, setStores] = useState<Store[]>(draft.store ? [draft.store] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Counts searches, so a new set of results plays its entrance even for the same stores.
  const [searches, setSearches] = useState(0);

  async function find() {
    if (!/^\d{5}$/.test(zip)) {
      setError('Enter a 5-digit ZIP code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const found = await api.findStores(zip);
      setStores(found);
      setSearches((n) => n + 1);
      edit({ zip });
      if (found.length === 0) setError('No Kroger-family stores found near that ZIP.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <FadeIn delay={CONTENT_DELAY} style={[styles.zipRow, largeText && styles.stacked]}>
        <TextInput
          accessibilityLabel="ZIP code"
          placeholder="ZIP code"
          placeholderTextColor={colors.subtle}
          keyboardType="number-pad"
          maxLength={5}
          value={zip}
          onChangeText={setZip}
          onSubmitEditing={find}
          style={styles.zipInput}
        />
        {/* Sized to its label, never squeezed: a fixed width wrapped "Find stores". */}
        <View style={styles.rowButton}>
          <Button label="Find stores" onPress={find} busy={busy} />
        </View>
      </FadeIn>
      {error && (
        <FadeIn key={error}>
          <Banner tone="danger">{error}</Banner>
        </FadeIn>
      )}
      {stores.map((s, i) => {
        const on = draft.store?.locationId === s.locationId;
        return (
          <FadeIn key={`${searches}-${s.locationId}`} delay={staggerDelay(i, CONTENT_DELAY)}>
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={`${s.name}, ${s.address.line1}, ${s.address.city}`}
              accessibilityState={{ checked: on }}
              onPress={() => edit({ store: s, zip })}
              style={[styles.card, styles.storeRow, on && styles.storeOn]}
            >
              <View style={[styles.iconTile, { backgroundColor: colors.infoSurface }]}>
                <Ionicons name="location-outline" size={20} color={colors.info} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>{s.name}</Text>
                <Text style={text.muted}>
                  {s.address.line1}, {s.address.city}
                </Text>
              </View>
              <View style={[styles.radio, on && styles.radioOn]} />
            </Pressable>
          </FadeIn>
        );
      })}
    </View>
  );
}

function PantryStep({ draft, edit }: StepProps) {
  const { api } = useApp();
  const largeText = useLargeText();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadKrogerSession()
      .then((id) => setConnected(!!id))
      .catch(() => {});
  }, []);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      await signInToKroger(api);
      setConnected(true);
    } catch (err) {
      if (!(err instanceof SignInCancelled)) setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const owned = draft.ownedStaples;
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.chips}>
        {STAPLES.map(([id, label], i) => (
          <FadeIn key={id} delay={staggerDelay(i, CONTENT_DELAY)} distance={8}>
            <Chip
              label={label}
              selected={owned.includes(id)}
              onPress={() =>
                edit({
                  ownedStaples: owned.includes(id) ? owned.filter((x) => x !== id) : [...owned, id],
                })
              }
            />
          </FadeIn>
        ))}
      </View>
      <FadeIn
        delay={staggerDelay(STAPLES.length, CONTENT_DELAY + 60)}
        style={[styles.card, largeText && !connected ? styles.connectStacked : styles.storeRow]}
      >
        <View style={styles.connectBody}>
          <View style={[styles.iconTile, { backgroundColor: colors.text }]}>
            <Ionicons name="cart-outline" size={20} color={colors.surface} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.rowTitle}>
              {connected ? 'Kroger account connected' : 'Connect your Kroger account'}
            </Text>
            <Text style={text.muted}>
              {connected
                ? 'You can send your list to your Kroger cart.'
                : 'Optional. Lets you send your list to your Kroger cart.'}
            </Text>
          </View>
        </View>
        {connected ? (
          <FadeIn distance={6}>
            <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
          </FadeIn>
        ) : (
          // Sized to its label, never squeezed: a fixed width wrapped "Connect" onto two
          // lines. With large text it goes full width under the text instead.
          <View style={largeText ? undefined : styles.rowButton}>
            <Button label="Connect" variant="secondary" onPress={connect} busy={busy} />
          </View>
        )}
      </FadeIn>
      {error && (
        <FadeIn key={error}>
          <Banner tone="danger">{error}</Banner>
        </FadeIn>
      )}
    </View>
  );
}

function ReadyStep({ draft, onEdit }: { draft: Profile; onEdit(step: number): void }) {
  const names = draft.members.map((m) => m.name.trim()).filter(Boolean);
  const rows: Array<[label: string, value: string, step: number, missing: boolean]> = [
    [
      'People',
      names.length ? names.join(', ') : 'Add who is eating',
      1,
      !stepIsValid('people', draft),
    ],
    [
      'Budget',
      draft.budgetCents > 0 ? `${formatCents(draft.budgetCents)} a week` : 'Set a budget',
      2,
      !stepIsValid('budget', draft),
    ],
    ['Store', draft.store?.name ?? 'Choose your store', 3, !draft.store],
    [
      'Pantry',
      `${draft.ownedStaples.length} ${draft.ownedStaples.length === 1 ? 'staple' : 'staples'}`,
      4,
      false,
    ],
  ];
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.card, { padding: 0, gap: 0, overflow: 'hidden' }]}>
        {rows.map(([label, value, step, missing], i) => (
          <FadeIn key={label} delay={staggerDelay(i, CONTENT_DELAY)} distance={8}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${value}. Change`}
              onPress={() => onEdit(step)}
              style={[styles.summaryRow, i > 0 && styles.divider]}
            >
              <Text style={[text.muted, { width: 72 }]}>{label}</Text>
              <Text
                style={[styles.rowTitle, { flex: 1 }, missing && { color: colors.warning }]}
                numberOfLines={1}
              >
                {value}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.subtle} />
            </Pressable>
          </FadeIn>
        ))}
      </View>
      <FadeIn delay={staggerDelay(rows.length, CONTENT_DELAY + 60)} style={styles.pitch}>
        <Ionicons name="sparkles-outline" size={20} color={colors.inkAccent} />
        <Text style={styles.pitchText}>
          We'll pick 21 meals and daily snacks that stay under budget and land close to everyone's
          calories.
        </Text>
      </FadeIn>
    </View>
  );
}

function PlanFirstWeek({
  draft,
  plan,
  onDone,
}: {
  draft: Profile;
  plan(profile: Profile): Promise<PlanResponse>;
  onDone(profile: Profile, plan: PlanResponse | null): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = isProfileComplete(draft) && stepIsValid('people', draft);
  const profile: Profile = {
    ...draft,
    members: draft.members.map((m) => ({ ...m, name: m.name.trim() })),
  };

  async function start() {
    setBusy(true);
    setError(null);
    try {
      onDone(profile, await plan(profile));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.sm }}>
      {error && <Banner tone="danger">{error}</Banner>}
      {!ready && (
        <Text style={[text.muted, { textAlign: 'center' }]}>
          Add who's eating, a budget and a store to plan your week.
        </Text>
      )}
      <Button label="Plan my first week" onPress={start} busy={busy} disabled={!ready} />
      {(error || !ready) && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onDone(profile, null)}
          hitSlop={8}
          style={styles.later}
        >
          <Text style={styles.skipText}>Finish without planning</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg + 4,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCount: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted },
  skip: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  skipText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  progress: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: space.lg + 4,
    paddingTop: space.lg,
  },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: colors.borderStrong,
  },
  progressDone: { backgroundColor: colors.primary },
  content: { paddingHorizontal: space.lg + 4, paddingTop: space.xl, gap: space.xl },
  title: {
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -0.5,
    color: colors.text,
  },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.muted },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg + 4,
    paddingTop: space.md,
    backgroundColor: colors.background,
  },
  welcome: { flexGrow: 1, paddingHorizontal: space.xl, gap: space.xxl },
  hero: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -1,
    color: colors.text,
  },
  later: { alignSelf: 'center', paddingVertical: space.sm },
  preview: { backgroundColor: colors.ink, borderRadius: 28, padding: 22, gap: space.md },
  previewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  previewLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  previewValue: {
    fontFamily: fonts.display,
    fontSize: 32,
    letterSpacing: -1,
    color: colors.surface,
  },
  previewPill: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.inkAccent,
    backgroundColor: colors.inkRaised,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  previewTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.inkTrack,
    overflow: 'hidden',
  },
  previewFill: { backgroundColor: colors.inkBar },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.inkRaised,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  previewRowValue: { fontFamily: fonts.semibold, fontSize: 13, color: colors.surface },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg + 2,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.primary },
  nameInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
    paddingVertical: space.sm,
  },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: 4,
  },
  stepperButton: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 60,
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  addPerson: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPersonText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  budgetCard: { alignItems: 'center', paddingVertical: space.xl },
  budgetRow: { flexDirection: 'row', alignItems: 'center' },
  budgetDollar: { fontFamily: fonts.display, fontSize: 40, color: colors.muted },
  budgetInput: {
    fontFamily: fonts.display,
    fontSize: 54,
    color: colors.text,
    paddingVertical: 0,
  },
  presets: { flexDirection: 'row', gap: space.sm },
  preset: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetOn: { backgroundColor: colors.text, borderColor: colors.text },
  presetText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  zipRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  zipInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  rowButton: { flexShrink: 0 },
  // Large text: the row's button moves under its text, full width.
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  connectBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  connectStacked: { gap: space.md, padding: space.md + 2 },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md + 2 },
  storeOn: { borderColor: colors.primary, borderWidth: 2, padding: space.md + 1 },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.borderStrong,
  },
  radioOn: { borderWidth: 6, borderColor: colors.primary },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md + 3,
  },
  divider: { borderTopWidth: 1, borderColor: colors.surfaceMuted },
  pitch: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    backgroundColor: colors.ink,
    borderRadius: radius.lg + 2,
    padding: space.lg,
  },
  pitchText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: '#D7E7E0' },
});
