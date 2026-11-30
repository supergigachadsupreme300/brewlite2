const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'https://brewlite2.duckdns.org';

import type { CartItem } from './cart';

export async function fetchUserCart(token: string): Promise<CartItem[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/cart`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function saveUserCart(token: string, cart: CartItem[]): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/cart`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ items: cart }),
    });
  } catch {
    // ignore
  }
}

export async function clearUserCart(token: string): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/cart`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore
  }
}