import type { AddonContext } from "@wealthfolio/addon-sdk";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@wealthfolio/ui";
import { useCallback, useEffect, useState } from "react";
import { AddonPage, AssetCell, EmptyCard, errorText, MessagesAlert, PageMeta, TableCard } from "../components/layout";
import { parseSeries } from "../lib/bond";
import { percentToBp } from "../lib/cpi";
import { today } from "../lib/dates";
import { formatDateTime, formatDay, formatMoney, formatNumber, t, useI18n } from "../lib/i18n";
import { loadLastRun, loadSettings, saveSettings, type LastRun, type Settings } from "../lib/store";
import {
  checkPosition,
  runSync,
  type BondPosition,
  type CouponNotice,
  type Mismatch,
  type SyncResult,
} from "../lib/sync";

const price = (value: number) => formatNumber(value, 2);

interface State {
  positions: BondPosition[];
  settings: Settings;
  result?: SyncResult;
  lastRun?: LastRun | null;
  cpiFetchedAt?: string;
}

export function BondsPage({ ctx }: { ctx: AddonContext }) {
  useI18n();
  const api = ctx.api;
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, Mismatch[]>>({});

  const run = useCallback(
    async (label: string, options: Parameters<typeof runSync>[1] = {}) => {
      setBusy(label);
      setError(null);
      try {
        const out = await runSync(api, options);
        const lastRun = await loadLastRun(api.storage);
        setState({ ...out, lastRun });
        if (!options.dryRun && out.result.written) {
          api.toast.success(`${t("addon.title")}: ${t("addon.quotesSaved", { count: out.result.written })}`);
        }
        return out;
      } catch (e) {
        setError(errorText(e));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [api],
  );

  useEffect(() => {
    void run(t("page.loading"), { dryRun: true });
  }, [run]);

  const updateSettings = async (change: (settings: Settings) => void) => {
    const settings = await loadSettings(api.storage);
    change(settings);
    await saveSettings(api.storage, settings);
    await run(t("page.recalculating"), { dryRun: true });
  };

  const check = async () => {
    if (!state) return;
    setBusy(t("page.checking"));
    const out: Record<string, Mismatch[]> = {};
    for (const position of state.positions)
      if (position.bond) out[position.assetId] = await checkPosition(api, position);
    setChecks(out);
    setBusy(null);
  };

  const fixMismatches = async () => {
    const days = Object.values(checks).flatMap((list) => list.map((m) => m.day));
    if (!days.length) return;
    days.sort();
    await run(t("page.fixing"), { from: days[0], onlyChanged: true });
    await check();
  };

  const errorAlert = error && <MessagesAlert title={t("addon.error")} messages={[error]} />;

  if (!state) {
    return (
      <AddonPage title={t("addon.title")} subtitle={t("page.subtitle")}>
        {errorAlert || <p className="text-sm text-muted-foreground">{busy}</p>}
      </AddonPage>
    );
  }

  const pending = state.result?.written ?? 0;
  const mismatchCount = Object.values(checks).reduce((sum, list) => sum + list.length, 0);

  return (
    <AddonPage
      title={t("addon.title")}
      subtitle={t("page.subtitle")}
      actions={
        <>
          <Button variant="outline" disabled={!!busy} onClick={() => void check()}>
            {t("page.check")}
          </Button>
          <Button disabled={!!busy} onClick={() => void run(t("page.saving"), { forceCpi: true })}>
            {busy ?? t("page.refresh")}
          </Button>
        </>
      }
    >
      {errorAlert}
      <MessagesAlert title={t("page.problems")} messages={state.result?.errors ?? []} />

      {mismatchCount > 0 && (
        <Alert variant="warning">
          <AlertTitle>{t("check.mismatches", { count: mismatchCount })}</AlertTitle>
          <AlertDescription>
            <ul className="mt-2 text-sm">
              {Object.entries(checks).flatMap(([assetId, list]) =>
                list.slice(0, 5).map((m) => (
                  <li key={assetId + m.day}>
                    {t("check.mismatch", {
                      symbol: state.positions.find((p) => p.assetId === assetId)?.symbol ?? "",
                      day: formatDay(m.day),
                      stored: price(m.stored),
                      expected: m.expected === null ? "—" : price(m.expected),
                    })}
                  </li>
                )),
              )}
            </ul>
            <Button className="mt-3" size="sm" disabled={!!busy} onClick={() => void fixMismatches()}>
              {t("check.overwrite")}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {Object.keys(checks).length > 0 && mismatchCount === 0 && (
        <Alert variant="success">
          <AlertTitle>{t("check.allMatch")}</AlertTitle>
        </Alert>
      )}

      <CouponsCard
        coupons={state.result?.coupons ?? []}
        onAcknowledge={(key) => updateSettings((s) => void s.acknowledgedCoupons.push(key))}
      />
      <MissingCpiCard months={state.result?.missingCpi ?? []} settings={state.settings} onChange={updateSettings} />
      <UnknownSeriesCard positions={state.positions} onChange={updateSettings} />

      <PositionsTable
        positions={state.positions}
        checks={checks}
        onChange={updateSettings}
        onOpen={(assetId) => void api.navigation.navigate(`/holdings/${encodeURIComponent(assetId)}`)}
      />

      <PageMeta
        lines={[
          state.lastRun && t("meta.lastRun", { date: formatDateTime(state.lastRun.at), count: state.lastRun.written }),
          pending ? t("meta.pending", { count: pending }) : t("meta.upToDate"),
          state.cpiFetchedAt && t("meta.cpiFetched", { date: formatDateTime(state.cpiFetchedAt) }),
          state.positions.length > 0 && t("meta.hint"),
        ]}
      />
    </AddonPage>
  );
}

function PositionsTable({
  positions,
  checks,
  onChange,
  onOpen,
}: {
  positions: BondPosition[];
  checks: Record<string, Mismatch[]>;
  onChange: (change: (s: Settings) => void) => Promise<void>;
  onOpen: (assetId: string) => void;
}) {
  if (!positions.length) return <EmptyCard text={t("positions.empty")} />;
  const day = today();
  return (
    <TableCard>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("table.asset")}</TableHead>
            <TableHead>{t("positions.series")}</TableHead>
            <TableHead>{t("positions.purchase")}</TableHead>
            <TableHead>{t("positions.maturity")}</TableHead>
            <TableHead className="text-end">{t("table.quantity")}</TableHead>
            <TableHead className="text-end">{t("table.price")}</TableHead>
            <TableHead className="text-end">{t("table.date")}</TableHead>
            <TableHead>{t("positions.status")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {positions.map((p) => {
            const mismatches = checks[p.assetId]?.length ?? 0;
            return (
              <TableRow key={p.assetId}>
                <TableCell>
                  <AssetCell
                    symbol={p.symbol}
                    name={p.name}
                    instrumentType={p.instrumentType}
                    exchangeMic={p.exchangeMic}
                    onOpen={() => onOpen(p.assetId)}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    key={`series-${p.series ?? ""}`}
                    className="h-8 w-28 uppercase"
                    defaultValue={p.series ?? ""}
                    placeholder="EDO0336"
                    onBlur={(e) => {
                      const value = e.target.value.trim().toUpperCase();
                      if (value === (p.series ?? "")) return;
                      if (value && !parseSeries(value)) return;
                      void onChange((s) => {
                        s.assets[p.assetId] = { ...s.assets[p.assetId], series: value || undefined };
                      });
                    }}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    key={`purchase-${p.purchase ?? ""}`}
                    type="date"
                    className="h-8 w-36"
                    defaultValue={p.purchase ?? ""}
                    onBlur={(e) => {
                      const value = e.target.value;
                      if (value === (p.purchase ?? "")) return;
                      void onChange((s) => {
                        s.assets[p.assetId] = { ...s.assets[p.assetId], purchase: value || undefined };
                      });
                    }}
                  />
                </TableCell>
                <TableCell className="tabular-nums">{p.bond ? formatDay(p.bond.maturity) : "—"}</TableCell>
                <TableCell className="text-end tabular-nums">{formatNumber(p.quantity)}</TableCell>
                <TableCell className="text-end font-medium tabular-nums">
                  {p.lastManualPrice !== undefined ? formatMoney(p.lastManualPrice, p.currency) : "—"}
                </TableCell>
                <TableCell className={`text-end tabular-nums ${p.lastManual === day ? "" : "text-muted-foreground"}`}>
                  {p.lastManual ? formatDay(p.lastManual) : "—"}
                </TableCell>
                <TableCell className="max-w-64">
                  {p.disabled ? (
                    <Badge variant="secondary">{t("positions.disabled")}</Badge>
                  ) : p.problem ? (
                    <span className="text-xs text-destructive">{p.problem}</span>
                  ) : (
                    <Badge variant={mismatches ? "warning-subtle" : "success-subtle"}>
                      {mismatches ? t("positions.differences", { count: mismatches }) : t("positions.ok")}
                    </Badge>
                  )}
                  {p.warning && <div className="mt-1 text-xs text-muted-foreground">{p.warning}</div>}
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void onChange((s) => {
                        s.assets[p.assetId] = { ...s.assets[p.assetId], disabled: !p.disabled };
                      })
                    }
                  >
                    {p.disabled ? t("positions.enable") : t("positions.disable")}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableCard>
  );
}

function CouponsCard({ coupons, onAcknowledge }: { coupons: CouponNotice[]; onAcknowledge: (key: string) => void }) {
  if (!coupons.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("coupons.title")}</CardTitle>
        <CardDescription>{t("coupons.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {coupons.map((c) => (
          <div key={c.key} className="flex items-center justify-between gap-4 text-sm">
            <span>
              {t("coupons.line", {
                symbol: c.symbol,
                day: formatDay(c.day),
                period: c.period,
                perBond: formatMoney(c.grosze / 100, "PLN"),
                total: formatMoney((c.grosze * c.quantity) / 100, "PLN"),
              })}
            </span>
            <Button size="sm" variant="outline" onClick={() => onAcknowledge(c.key)}>
              {t("coupons.recorded")}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function MissingCpiCard({
  months,
  settings,
  onChange,
}: {
  months: string[];
  settings: Settings;
  onChange: (change: (s: Settings) => void) => Promise<void>;
}) {
  const entered = Object.keys(settings.cpi);
  const shown = [...new Set([...months, ...entered])].sort();
  if (!shown.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cpi.title")}</CardTitle>
        <CardDescription>{t("cpi.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {shown.map((month) => (
          <label key={month} className="flex items-center gap-3 text-sm">
            <span className="w-20">{month}</span>
            <Input
              key={`${month}-${settings.cpi[month] ?? ""}`}
              className="h-8 w-24"
              defaultValue={settings.cpi[month] !== undefined ? String(settings.cpi[month] / 100) : ""}
              onBlur={(e) => {
                const bp = e.target.value.trim() ? percentToBp(e.target.value) : null;
                if (e.target.value.trim() && bp === null) return;
                void onChange((s) => {
                  if (bp === null) delete s.cpi[month];
                  else s.cpi[month] = bp;
                });
              }}
            />
            <span>%</span>
          </label>
        ))}
      </CardContent>
    </Card>
  );
}

function UnknownSeriesCard({
  positions,
  onChange,
}: {
  positions: BondPosition[];
  onChange: (change: (s: Settings) => void) => Promise<void>;
}) {
  const unknown = [...new Set(positions.filter((p) => p.unknownSeries && p.series).map((p) => p.series!))];
  const [values, setValues] = useState<Record<string, { first: string; margin: string }>>({});
  if (!unknown.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("series.title")}</CardTitle>
        <CardDescription>{t("series.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {unknown.map((series) => {
          const v = values[series] ?? { first: "", margin: "" };
          const set = (patch: Partial<typeof v>) => setValues({ ...values, [series]: { ...v, ...patch } });
          const firstBp = percentToBp(v.first);
          const marginBp = v.margin.trim() ? percentToBp(v.margin) : 0;
          return (
            <div key={series} className="flex items-center gap-3 text-sm">
              <span className="w-20 font-medium">{series}</span>
              <Input
                className="h-8 w-24"
                placeholder={t("series.firstRate")}
                value={v.first}
                onChange={(e) => set({ first: e.target.value })}
              />
              <Input
                className="h-8 w-24"
                placeholder={t("series.margin")}
                value={v.margin}
                onChange={(e) => set({ margin: e.target.value })}
              />
              <Button
                size="sm"
                disabled={firstBp === null || marginBp === null}
                onClick={() =>
                  void onChange((s) => {
                    s.series[series] = { firstBp: firstBp!, marginBp: marginBp! };
                  })
                }
              >
                {t("series.save")}
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
