# Deploying the API and installing the app

The API runs on [Render](https://render.com)'s free web service and the database on
[Neon](https://neon.com)'s free Postgres. The app is built with
[EAS Build](https://docs.expo.dev/build/introduction/). All three have free plans.
You make the accounts and enter the secrets yourself. No key is ever committed.

| Piece  | Free plan limits (December 2026)                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------ |
| Render | 750 instance hours a month. Sleeps after 15 minutes idle; the next request wakes it in about a minute.             |
| Neon   | 1 GB storage and 100 compute hours a month per project. Suspends after 5 minutes idle and wakes in under a second. |
| EAS    | A monthly allowance of free builds (queued behind paid builds).                                                    |

Render also has a free Postgres, but it is deleted after 30 days, so we use Neon.

## 1. Database (Neon)

1. Sign up at [neon.com](https://neon.com) and create a project (Postgres 16 or newer, a US
   region close to Render's, e.g. US East (Ohio) or US West (Oregon)).
2. On the project dashboard, click **Connect** and copy the connection string. It looks
   like `postgresql://user:password@ep-....neon.tech/neondb?sslmode=require`. Keep it
   for the next step; don't paste it anywhere else.

The API creates its tables and loads the curated recipes itself on every start.

## 2. API (Render)

1. Sign up at [render.com](https://render.com) with your GitHub account and allow it to
   see `barjr/meal-planner`.
2. Click **New > Blueprint**, pick the repository, and Render reads `render.yaml`.
3. Render asks for the secret values. Fill in:
   - `DATABASE_URL`: the Neon connection string.
   - `SPOONACULAR_API_KEY`: your Spoonacular key (leave empty to turn Discover off).
   - `KROGER_CLIENT_ID` and `KROGER_CLIENT_SECRET`: from
     [developer.kroger.com](https://developer.kroger.com). Leave both empty to stay in
     mock mode.
   - `KROGER_REDIRECT_URI`: `https://meal-planner-api.onrender.com/kroger/callback`. If
     Render gives the service a different address, use that address instead.
4. Click **Apply**. The first deploy takes a few minutes. When it's done, open
   `https://meal-planner-api.onrender.com/health` and you should see
   `{"ok":true,"krogerMode":"mock"}`.

Every push to `main` that touches the API redeploys it.

### Switching to live Kroger prices

1. In the Kroger developer portal, open your app and add the redirect URI
   `https://meal-planner-api.onrender.com/kroger/callback` (the same value as
   `KROGER_REDIRECT_URI`). Keep the `localhost` one for development.
2. In Render, open **meal-planner-api > Environment**, set `KROGER_MODE` to `live`, and
   save. Render redeploys.
3. Copy your product matches into the new database. On your computer, from
   `apps/api`, with the `product-mapping.json` you made earlier:
   ```sh
   DATABASE_URL='<the Neon connection string>' pnpm kroger:map apply
   ```
   Type the connection string into your own terminal only. Products without a match
   have no price in live mode, so the planner leaves out the recipes that need them.

## 3. The app (EAS)

1. Sign up at [expo.dev](https://expo.dev).
2. On your computer, from `apps/mobile`:
   ```sh
   pnpm dlx eas-cli login
   pnpm dlx eas-cli init            # links the project; commit the projectId it adds to app.json
   pnpm dlx eas-cli env:create --environment preview --name EXPO_PUBLIC_API_URL \
     --value https://meal-planner-api.onrender.com --visibility plaintext
   pnpm dlx eas-cli env:create --environment production --name EXPO_PUBLIC_API_URL \
     --value https://meal-planner-api.onrender.com --visibility plaintext
   ```
   The API address isn't a secret; Kroger and Spoonacular keys never go in the app.

### Android

```sh
pnpm dlx eas-cli build --profile preview --platform android
```

When the build finishes, open the link it prints (or scan its QR code) on your phone
and install the APK. Android asks you to allow installs from your browser once.

### iPhone

Installing your own build on an iPhone needs the
[Apple Developer Program](https://developer.apple.com/programs/) ($99 a year):

```sh
pnpm dlx eas-cli device:create     # register your iPhone (open the link on the phone)
pnpm dlx eas-cli build --profile preview --platform ios
```

Then open the build link on the iPhone to install it. For TestFlight instead, build
with `--profile production` and run `pnpm dlx eas-cli submit --platform ios`.

Without the paid program, keep using Expo Go, now pointed at the deployed API so your
computer doesn't need to run the server:

```sh
EXPO_PUBLIC_API_URL=https://meal-planner-api.onrender.com pnpm --filter @meal-planner/mobile start --tunnel
```

### Kroger sign-in from the installed app

The installed app returns from Kroger sign-in through its `mealplanner://` link, which
the API already accepts. Nothing else to set.
