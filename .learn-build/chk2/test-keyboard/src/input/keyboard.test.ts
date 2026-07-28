import { describe, expect, it } from 'vitest';
import { IN_RIGHT, IN_THRUST } from 'core/input';
import { createInput } from 'input/keyboard';

const key = (type: string, code: string): KeyboardEvent => new KeyboardEvent(type, { code });

describe('createInput', () => {
  it('ORs every held binding into one number', () => {
    const target = new EventTarget();
    const src = createInput(target);
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(src.read()).toBe(IN_THRUST);
    target.dispatchEvent(key('keydown', 'KeyD'));
    expect(src.read()).toBe(IN_THRUST | IN_RIGHT);
    target.dispatchEvent(key('keyup', 'KeyW'));
    expect(src.read()).toBe(IN_RIGHT);
    src.dispose();
  });

  it('ignores keys it has no binding for', () => {
    const target = new EventTarget();
    const src = createInput(target);
    target.dispatchEvent(key('keydown', 'KeyZ'));
    expect(src.read()).toBe(0);
    src.dispose();
  });

  it('drops every held key when the window loses focus', () => {
    const target = new EventTarget();
    const src = createInput(target);
    target.dispatchEvent(key('keydown', 'KeyW'));
    target.dispatchEvent(new Event('blur'));
    expect(src.read()).toBe(0);
    src.dispose();
  });

  it('stops listening after dispose', () => {
    const target = new EventTarget();
    const src = createInput(target);
    src.dispose();
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(src.read()).toBe(0);
  });
});
