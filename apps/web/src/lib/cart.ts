export type CartItem = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  size?: 'S' | 'M' | 'L';
  toppings?: string[];
};

export type CartUser = string | { id?: string; userId?: string; user?: { id?: string } } | null | undefined;

export function getCurrentUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem('userId');
    if (stored && stored.trim()) return stored.trim();
    const token = window.localStorage.getItem('token');
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')),
    );
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export function normalizeUserId(user?: CartUser): string | null {
  if (user == null) return null;
  if (typeof user === 'string') {
    const trimmed = user.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof user === 'object') {
    const candidate =
      user.userId ?? user.id ?? user.user?.id ?? null;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

export function cartStorageKey(user?: CartUser): string {
  const userId = normalizeUserId(user);
  return userId ? `brewlite_cart_${userId}` : 'brewlite_cart';
}

export function readCart(
  storage: { getItem: (key: string) => string | null } | null,
  user?: CartUser,
): CartItem[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(cartStorageKey(user));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i) =>
        i &&
        typeof i.productId === 'string' &&
        typeof i.name === 'string' &&
        typeof i.price === 'number' &&
        typeof i.quantity === 'number' &&
        i.quantity > 0,
    );
  } catch {
    return [];
  }
}

export function writeCart(
  storage: { setItem: (key: string, value: string) => void } | null,
  cart: CartItem[],
  user?: CartUser,
): void {
  if (!storage) return;
  try {
    storage.setItem(cartStorageKey(user), JSON.stringify(cart));
  } catch {
    // ignore
  }
}

export function addItem(cart: CartItem[], item: CartItem): CartItem[] {
  const existingIndex = cart.findIndex(
    (c) =>
      c.productId === item.productId &&
      c.size === item.size &&
      JSON.stringify(c.toppings ?? []) === JSON.stringify(item.toppings ?? []),
  );
  if (existingIndex >= 0) {
    const next = [...cart];
    next[existingIndex] = {
      ...next[existingIndex],
      quantity: next[existingIndex].quantity + item.quantity,
    };
    return next;
  }
  return [...cart, item];
}

export function updateQuantity(cart: CartItem[], index: number, delta: number): CartItem[] {
  if (index < 0 || index >= cart.length) return cart;
  const next = [...cart];
  const item = next[index];
  const newQty = item.quantity + delta;
  if (newQty <= 0) {
    next.splice(index, 1);
  } else {
    next[index] = { ...item, quantity: newQty };
  }
  return next;
}

export function removeItem(cart: CartItem[], index: number): CartItem[] {
  if (index < 0 || index >= cart.length) return cart;
  return cart.filter((_, i) => i !== index);
}

export function clearCart(
  storage?: { removeItem: (key: string) => void } | null,
  user?: CartUser,
): CartItem[] {
  if (storage && typeof storage.removeItem === 'function') {
    clearCartStorage(storage, user);
  }
  return [];
}

export function clearCartStorage(
  storage: { removeItem: (key: string) => void } | null,
  user?: CartUser,
): void {
  if (!storage) return;
  try {
    storage.removeItem(cartStorageKey(user));
  } catch {
    // ignore
  }
}

export function subtotal(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

export function totalItems(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

// Aliases for compatibility with possible naming in tests / callers
export const getCartKey = cartStorageKey;
export const getUserCartKey = cartStorageKey;
export const cartKey = cartStorageKey;