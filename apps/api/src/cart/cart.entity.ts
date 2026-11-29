export interface CartItem {
  productId: string;
  quantity: number;
  size?: 'S' | 'M' | 'L';
  toppings?: string[];
}

export interface Cart {
  userId: string;
  items: CartItem[];
  updatedAt: string;
}