import { useMemo, useState } from "react";
import "./styles.css";

interface CartItem {
  id: string;
  name: string;
  price: number;
}

const CATALOG: Omit<CartItem, "id">[] = [
  { name: "Ceramic Mug", price: 14 },
  { name: "Linen Tote", price: 28 },
  { name: "Desk Lamp", price: 46 },
  { name: "Notebook Set", price: 18 },
];

export interface CartProps {
  initialItems?: CartItem[];
}

export function App({ initialItems }: CartProps) {
  const [items, setItems] = useState<CartItem[]>(
    initialItems ?? [
      { id: "1", name: "Ceramic Mug", price: 14 },
      { id: "2", name: "Linen Tote", price: 28 },
    ],
  );

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.price, 0),
    [items],
  );

  const addRandom = () => {
    const pick = CATALOG[Math.floor(Math.random() * CATALOG.length)]!;
    setItems((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...pick,
      },
    ]);
  };

  const remove = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="mfe-cart" data-mfe="cart-summary">
      <h2 className="mfe-cart__title">Mini Cart</h2>
      <p className="mfe-cart__sub">Interactive summary with add & remove</p>
      {items.length === 0 ? (
        <p className="mfe-cart__empty">Your cart is empty.</p>
      ) : (
        <ul className="mfe-cart__list">
          {items.map((item) => (
            <li key={item.id} className="mfe-cart__item">
              <span className="mfe-cart__item-name">{item.name}</span>
              <span className="mfe-cart__item-price">
                ${item.price.toFixed(2)}
              </span>
              <button
                type="button"
                className="mfe-cart__remove"
                onClick={() => remove(item.id)}
                aria-label={`Remove ${item.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mfe-cart__footer">
        <span className="mfe-cart__subtotal">
          Subtotal: ${subtotal.toFixed(2)}
        </span>
        <button type="button" className="mfe-cart__btn" onClick={addRandom}>
          Add item
        </button>
      </div>
    </div>
  );
}
