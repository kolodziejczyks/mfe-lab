import { useState } from "react";
import "./styles.css";

export interface PromoProps {
  headline?: string;
  offer?: string;
}

type Status = "open" | "claimed" | "dismissed";

export function App({
  headline = "Weekend shipping is on us",
  offer = "Claim free express shipping on orders over $40. Limited time.",
}: PromoProps) {
  const [status, setStatus] = useState<Status>("open");

  if (status === "dismissed") {
    return (
      <div className="mfe-promo" data-mfe="promo-banner">
        <p className="mfe-promo__dismissed">
          Promo dismissed for this session.
        </p>
        <button
          type="button"
          className="mfe-promo__btn mfe-promo__btn--dismiss"
          onClick={() => setStatus("open")}
        >
          Show again
        </button>
      </div>
    );
  }

  if (status === "claimed") {
    return (
      <div className="mfe-promo" data-mfe="promo-banner">
        <p className="mfe-promo__eyebrow">Promo applied</p>
        <p className="mfe-promo__claimed">Free express shipping unlocked.</p>
        <div className="mfe-promo__actions" style={{ marginTop: "0.75rem" }}>
          <button
            type="button"
            className="mfe-promo__btn mfe-promo__btn--dismiss"
            onClick={() => setStatus("open")}
          >
            Reset
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mfe-promo" data-mfe="promo-banner">
      <p className="mfe-promo__eyebrow">Limited offer</p>
      <h2 className="mfe-promo__title">{headline}</h2>
      <p className="mfe-promo__body">{offer}</p>
      <div className="mfe-promo__actions">
        <button
          type="button"
          className="mfe-promo__btn mfe-promo__btn--claim"
          onClick={() => setStatus("claimed")}
        >
          Claim offer
        </button>
        <button
          type="button"
          className="mfe-promo__btn mfe-promo__btn--dismiss"
          onClick={() => setStatus("dismissed")}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
