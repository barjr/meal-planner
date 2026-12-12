import { Alert, Platform } from 'react-native';
import { confirmDestructive } from '../src/components/confirm';

const ask = {
  title: 'Plan a new week?',
  message: 'It replaces your meals.',
  confirmLabel: 'Replace',
};

describe('confirmDestructive', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    jest.restoreAllMocks();
    delete (globalThis as { confirm?: unknown }).confirm;
  });

  it("uses the platform's alert with Cancel and a destructive action on a phone", () => {
    Platform.OS = 'ios';
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onConfirm = jest.fn();
    confirmDestructive({ ...ask, onConfirm });
    const buttons = alert.mock.calls[0]![2]!;
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ['Cancel', 'cancel'],
      ['Replace', 'destructive'],
    ]);
    expect(onConfirm).not.toHaveBeenCalled();
    buttons[1]!.onPress?.();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("uses the browser's confirm on web, where Alert does nothing", () => {
    Platform.OS = 'web';
    const alert = jest.spyOn(Alert, 'alert');
    const confirm = jest.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    (globalThis as { confirm?: unknown }).confirm = confirm;
    const onConfirm = jest.fn();
    confirmDestructive({ ...ask, onConfirm });
    expect(confirm).toHaveBeenCalledWith('Plan a new week?\n\nIt replaces your meals.');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    confirmDestructive({ ...ask, onConfirm });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });
});
