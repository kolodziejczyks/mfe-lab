import { useState } from "react";
import "./styles.css";

export interface CoinsProps {
  initialBalance?: number;
}

export function App({ initialBalance = 120 }: CoinsProps) {
  const [balance, setBalance] = useState(initialBalance);
  const [message, setMessage] = useState(
    "Earn coins on purchases, redeem at checkout.",
  );

  const earn = () => {
    setBalance((b) => b + 10);
    setMessage("Earned +10 loyalty coins.");
  };

  const redeem = () => {
    setBalance((b) => {
      if (b < 25) {
        setMessage("Need at least 25 coins to redeem.");
        return b;
      }
      setMessage("Redeemed 25 coins for a discount.");
      return b - 25;
    });
  };

  return (
    <div className="mfe-coins" data-mfe="coins-widget">
      <h2 className="mfe-coins__title">Loyalty Coins</h2>
      <p className="mfe-coins__sub">Interactive earn & redeem widget</p>
      <div className="mfe-coins__balance">
        <span className="mfe-coins__amount">{balance}</span>
        <span className="mfe-coins__unit">coins</span>
      </div>
      <div className="mfe-coins__actions">
        <button
          type="button"
          className="mfe-coins__btn mfe-coins__btn--earn"
          onClick={earn}
        >
          Earn +10
        </button>
        <button
          type="button"
          className="mfe-coins__btn"
          onClick={redeem}
          disabled={balance < 25}
        >
          Redeem 25
        </button>
      </div>
      <p className="mfe-coins__msg" role="status">
        {message}
      </p>
    </div>
  );
}
