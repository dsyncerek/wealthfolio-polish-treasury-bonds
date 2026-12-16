import {
  Alert,
  AlertDescription,
  AlertTitle,
  Card,
  CardContent,
  Page,
  PageContent,
  PageHeader,
  TickerAvatar,
} from "@wealthfolio/ui";
import type { ReactNode } from "react";

/**
 * Building blocks shared by the addon pages, so every addon page looks the same: a header with
 * title, short subtitle and actions; alerts; the positions table on its own; metadata at the bottom.
 * Keep this file identical across the addons.
 */

export function AddonPage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Page>
      <PageHeader
        heading={title}
        text={subtitle}
        actions={actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      />
      <PageContent className="space-y-6">{children}</PageContent>
    </Page>
  );
}

/** The positions table, without a title of its own. */
export function TableCard({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardContent className="p-0">{children}</CardContent>
    </Card>
  );
}

export function EmptyCard({ text }: { text: string }) {
  return (
    <Card>
      <CardContent className="p-6 text-sm text-muted-foreground">{text}</CardContent>
    </Card>
  );
}

/** First column of a positions table: logo, symbol and name; opens the holding in Wealthfolio. */
export function AssetCell({
  symbol,
  name,
  instrumentType,
  exchangeMic,
  onOpen,
}: {
  symbol: string;
  name?: string | null;
  instrumentType?: string | null;
  exchangeMic?: string | null;
  onOpen?: () => void;
}) {
  return (
    <div className={`-m-1 flex items-center p-1 ${onOpen ? "cursor-pointer" : ""}`} onClick={onOpen}>
      <TickerAvatar
        symbol={symbol}
        exchangeMic={exchangeMic}
        instrumentType={instrumentType}
        className="me-2 h-8 w-8 shrink-0"
      />
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold">{symbol}</span>
        {name && name !== symbol && <span className="line-clamp-1 text-xs text-muted-foreground">{name}</span>}
      </div>
    </div>
  );
}

/** One alert listing several messages, e.g. the errors of the last run. */
export function MessagesAlert({
  title,
  messages,
  variant = "destructive",
}: {
  title: string;
  messages: string[];
  variant?: "destructive" | "warning";
}) {
  if (!messages.length) return null;
  return (
    <Alert variant={variant}>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <ul className="list-disc ps-5">
          {messages.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** Small print under the table: last refresh, data sources, hints. */
export function PageMeta({ lines }: { lines: (string | false | null | undefined)[] }) {
  const shown = lines.filter((line): line is string => Boolean(line));
  if (!shown.length) return null;
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      {shown.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
