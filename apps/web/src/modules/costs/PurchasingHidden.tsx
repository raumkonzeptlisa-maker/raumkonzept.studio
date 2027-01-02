/** Steht in allen Panels, die Einkaufspreise zeigen würden. */
export function PurchasingHidden({ what }: { what: string }) {
  return (
    <p className="p-4 text-muted-foreground">
      {what} sehen nur Mitglieder mit dem Recht auf Einkaufspreise. Inhaber vergeben es auf der
      Seite des Studios.
    </p>
  );
}
