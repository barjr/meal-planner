import { fireEvent, render, screen } from '@testing-library/react-native';
import { Button } from '../src/components/ui';
import { shouldStack } from '../src/screens/OnboardingScreen';

describe('Button', () => {
  it('keeps its label in place under the spinner while busy, and ignores presses', async () => {
    const onPress = jest.fn();
    await render(<Button label="Connect" onPress={onPress} busy />);
    const button = screen.getByRole('button', { name: 'Connect' });
    expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    // Still laid out (so the button keeps its width), just hidden.
    expect(screen.getByText('Connect')).toHaveStyle({ opacity: 0 });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows its label when idle', async () => {
    const onPress = jest.fn();
    await render(<Button label="Connect" onPress={onPress} />);
    expect(screen.getByText('Connect')).not.toHaveStyle({ opacity: 0 });
    await fireEvent.press(screen.getByRole('button', { name: 'Connect' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('shouldStack', () => {
  it('keeps buttons beside their text at normal text size, even on a small phone', () => {
    expect(shouldStack(320, 1)).toBe(false);
    expect(shouldStack(393, 1)).toBe(false);
  });

  it('stacks on a small phone as soon as text is enlarged', () => {
    expect(shouldStack(320, 1.15)).toBe(true);
    expect(shouldStack(375, 1.2)).toBe(true);
  });

  it('stacks on any phone at large text sizes', () => {
    expect(shouldStack(430, 1.35)).toBe(true);
    expect(shouldStack(430, 3)).toBe(true);
  });

  it('keeps a wide phone side by side at a slightly larger size', () => {
    expect(shouldStack(430, 1.1)).toBe(false);
  });
});
