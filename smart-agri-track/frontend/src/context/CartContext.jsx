import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  addCartItem,
  clearCart as clearCartApi,
  getCart,
  removeCartItem,
  updateCartItem,
} from "../api";
import { useAuth } from "./AuthContext";

const CartContext = createContext(null);

const EMPTY = {
  items: [],
  itemCount: 0,
  subtotalPaise: 0,
  shippingPaise: 0,
  totalPaise: 0,
  freeShippingThresholdPaise: 99900,
  hasBlockingIssue: false,
};

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [cart, setCart] = useState(EMPTY);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) {
      setCart(EMPTY);
      return EMPTY;
    }
    setLoading(true);
    try {
      const data = await getCart();
      setCart(data);
      return data;
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh().catch(() => setCart(EMPTY));
  }, [refresh]);

  const addItem = useCallback(
    async (productId, quantity = 1) => {
      const data = await addCartItem(productId, quantity);
      setCart(data);
      return data;
    },
    []
  );

  const updateQuantity = useCallback(async (productId, quantity) => {
    const data = await updateCartItem(productId, quantity);
    setCart(data);
    return data;
  }, []);

  const removeItem = useCallback(async (productId) => {
    const data = await removeCartItem(productId);
    setCart(data);
    return data;
  }, []);

  const emptyCart = useCallback(async () => {
    const data = await clearCartApi();
    setCart(data);
    return data;
  }, []);

  return (
    <CartContext.Provider
      value={{
        cart,
        items: cart.items,
        itemCount: cart.itemCount,
        totalPaise: cart.totalPaise,
        subtotalPaise: cart.subtotalPaise,
        shippingPaise: cart.shippingPaise,
        hasBlockingIssue: cart.hasBlockingIssue,
        loading,
        refresh,
        addItem,
        updateQuantity,
        removeItem,
        emptyCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
