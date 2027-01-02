import { formatMoney, type Show, type ShownQuote, type ShowPage } from '@interior-studio/core';
import type { ReactNode } from 'react';
import { UNIT_LABELS } from '@/modules/library/labels';

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const day = (date: string) => date.split('-').reverse().join('.');

interface PageProps {
  page: ShowPage;
  /** Adresse eines Bildes. `null` heißt: Es ließ sich nicht laden. */
  urlOf: (sha256: string) => string | null | undefined;
  children?: ReactNode;
}
/** Eine Seite, in der Vorführung und über den Link dieselbe. */
export function ShowPageView({ page, urlOf, children }: PageProps) {
  const { title, text, image, products } = page;
  const url = image && urlOf(image.sha256);
  return (
    <article className="grid content-start gap-4" aria-label={title || 'Seite'}>
      {title !== '' && <h2 className="text-xl font-semibold wrap-anywhere">{title}</h2>}
      {image &&
        (url ? (
          <img
            src={url}
            alt={title || 'Bild'}
            width={image.width}
            height={image.height}
            className="mx-auto h-auto max-h-[75vh] w-auto max-w-full"
          />
        ) : (
          <p className="text-muted-foreground">
            {url === null ? 'Das Bild ließ sich nicht laden.' : 'Das Bild wird geladen.'}
          </p>
        ))}
      {text !== '' && <p className="max-w-prose whitespace-pre-line wrap-anywhere">{text}</p>}
      {products && products.length > 0 && (
        <table className="w-full text-left">
          <tbody className="divide-y">
            {products.map(({ name, detail, quantity, unit }, index) => (
              <tr key={index} className="align-top">
                <td className="py-2 wrap-anywhere">
                  {name}
                  <span className="block text-muted-foreground">{detail}</span>
                </td>
                <td className="py-2 text-right whitespace-nowrap tabular-nums">
                  {number.format(quantity)} {UNIT_LABELS[unit]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {products?.length === 0 && <p className="text-muted-foreground">Noch keine Artikel.</p>}
      {children}
    </article>
  );
}

export function ShowQuote({ quote, children }: { quote: ShownQuote; children?: ReactNode }) {
  return (
    <article className="grid content-start gap-4" aria-label={`Angebot ${quote.number}`}>
      <h2 className="text-xl font-semibold">Angebot {quote.number}</h2>
      <p className="text-muted-foreground">
        Vom {day(quote.date)}, gültig bis {day(quote.validUntil)}
      </p>
      {quote.intro !== '' && (
        <p className="max-w-prose whitespace-pre-line wrap-anywhere">{quote.intro}</p>
      )}
      <table className="w-full text-left" data-testid="shown-quote">
        <tbody className="divide-y">
          {quote.lines.map((line, index) => (
            <tr key={index} className="align-top">
              <td className="py-2 pr-3 wrap-anywhere">
                {line.text}
                <span className="block text-muted-foreground">{line.detail}</span>
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                {number.format(line.quantity)} {UNIT_LABELS[line.unit]}
              </td>
              <td className="py-2 text-right whitespace-nowrap tabular-nums">
                {formatMoney(line.net)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 text-right whitespace-nowrap tabular-nums">
          <tr>
            <th colSpan={2} className="pt-2 pr-3 font-normal">
              Summe netto
            </th>
            <td className="pt-2">{formatMoney(quote.net)}</td>
          </tr>
          <tr>
            <th colSpan={2} className="pr-3 font-normal">
              Umsatzsteuer {quote.tax.toLocaleString('de-DE')} %
            </th>
            <td>{formatMoney(quote.taxAmount)}</td>
          </tr>
          <tr className="font-semibold">
            <th colSpan={2} className="pr-3">
              Gesamtbetrag
            </th>
            <td>{formatMoney(quote.gross)}</td>
          </tr>
        </tfoot>
      </table>
      {quote.terms !== '' && (
        <p className="max-w-prose text-sm whitespace-pre-line wrap-anywhere">{quote.terms}</p>
      )}
      {children}
    </article>
  );
}

/** Wer dahintersteht. */
export function ShowSender({ sender }: { sender: Show['sender'] }) {
  if (!sender) return null;
  const place = `${sender.zip} ${sender.city}`.trim();
  return (
    <p className="text-sm text-muted-foreground">
      {[sender.name, sender.street, place, sender.phone, sender.email, sender.website]
        .filter(Boolean)
        .join(' · ')}
    </p>
  );
}
