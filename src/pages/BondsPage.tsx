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
  Page,
  PageContent,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TickerAvatar,
} from "@wealthfolio/ui";
import { useCallback, useEffect, useState } from "react";
import { parseSeries } from "../lib/bond";
import { percentToBp } from "../lib/cpi";
import { loadLastRun, loadSettings, saveSettings, type LastRun, type Settings } from "../lib/store";
import {
  checkPosition,
  runSync,
  type BondPosition,
  type CouponNotice,
  type Mismatch,
  type SyncResult,
} from "../lib/sync";

const pln = (value: number) => value.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface State {
  positions: BondPosition[];
  settings: Settings;
  result?: SyncResult;
  lastRun?: LastRun | null;
  cpiFetchedAt?: string;
}

export function BondsPage({ ctx }: { ctx: AddonContext }) {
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
          api.toast.success(`Zapisano kursów: ${out.result.written}`);
        }
        return out;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [api],
  );

  useEffect(() => {
    void run("Wczytywanie…", { dryRun: true });
  }, [run]);

  const updateSettings = async (change: (settings: Settings) => void) => {
    const settings = await loadSettings(api.storage);
    change(settings);
    await saveSettings(api.storage, settings);
    await run("Przeliczanie…", { dryRun: true });
  };

  const check = async () => {
    if (!state) return;
    setBusy("Sprawdzanie…");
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
    await run("Poprawianie…", { from: days[0], onlyChanged: true });
    await check();
  };

  if (!state) {
    return (
      <Page>
        <PageHeader heading="Obligacje skarbowe" />
        <PageContent>
          {error ? <ErrorAlert text={error} /> : <p className="text-muted-foreground">{busy}</p>}
        </PageContent>
      </Page>
    );
  }

  const pending = state.result?.written ?? 0;
  const mismatchCount = Object.values(checks).reduce((sum, list) => sum + list.length, 0);

  return (
    <Page>
      <PageHeader
        heading="Obligacje skarbowe"
        text="Dzienna wartość obligacji z narosłymi odsetkami, zapisywana jako kurs ręczny (MANUAL)."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" disabled={!!busy} onClick={() => void check()}>
              Sprawdź zapisane kursy
            </Button>
            <Button disabled={!!busy} onClick={() => void run("Zapisywanie…", { forceCpi: true })}>
              {busy ?? "Odśwież kursy"}
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-6">
        {error && <ErrorAlert text={error} />}

        <p className="text-sm text-muted-foreground">
          {state.lastRun
            ? `Ostatni zapis: ${new Date(state.lastRun.at).toLocaleString("pl-PL")}, kursów: ${state.lastRun.written}. `
            : ""}
          {pending
            ? `Do zapisania: ${pending} kursów (zapisują się same przy starcie aplikacji albo przyciskiem). `
            : "Kursy są aktualne. "}
          {state.cpiFetchedAt ? `Inflacja GUS pobrana ${new Date(state.cpiFetchedAt).toLocaleString("pl-PL")}.` : ""}
        </p>

        {state.result?.errors.map((text) => (
          <ErrorAlert key={text} text={text} />
        ))}

        <PositionsTable
          state={state}
          checks={checks}
          onChange={updateSettings}
          onOpen={(assetId) => void api.navigation.navigate(`/holdings/${encodeURIComponent(assetId)}`)}
        />

        {mismatchCount > 0 && (
          <Alert variant="warning">
            <AlertTitle>Różnice w zapisanych kursach: {mismatchCount}</AlertTitle>
            <AlertDescription>
              <ul className="mt-2 text-sm">
                {Object.entries(checks).flatMap(([assetId, list]) =>
                  list.slice(0, 5).map((m) => (
                    <li key={assetId + m.day}>
                      {state.positions.find((p) => p.assetId === assetId)?.symbol} {m.day}: zapisane {pln(m.stored)},
                      wyliczone {m.expected === null ? "—" : pln(m.expected)}
                    </li>
                  )),
                )}
              </ul>
              <Button className="mt-3" size="sm" disabled={!!busy} onClick={() => void fixMismatches()}>
                Nadpisz wyliczonymi
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {Object.keys(checks).length > 0 && mismatchCount === 0 && (
          <Alert variant="success">
            <AlertTitle>Wszystkie zapisane kursy zgadzają się z wyliczeniem.</AlertTitle>
          </Alert>
        )}

        <CouponsCard
          coupons={state.result?.coupons ?? []}
          onAcknowledge={(key) => updateSettings((s) => void s.acknowledgedCoupons.push(key))}
        />
        <MissingCpiCard months={state.result?.missingCpi ?? []} settings={state.settings} onChange={updateSettings} />
        <UnknownSeriesCard positions={state.positions} onChange={updateSettings} />
      </PageContent>
    </Page>
  );
}

function ErrorAlert({ text }: { text: string }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  );
}

function PositionsTable({
  state,
  checks,
  onChange,
  onOpen,
}: {
  state: State;
  checks: Record<string, Mismatch[]>;
  onChange: (change: (s: Settings) => void) => Promise<void>;
  onOpen: (assetId: string) => void;
}) {
  if (!state.positions.length) {
    return (
      <Card>
        <CardContent className="p-6 text-muted-foreground">
          Nie znaleziono obligacji. Dodatek rozpoznaje serię z nazwy lub symbolu aktywa (np. „EDO0336”, „COI-240330”)
          albo aktywa typu obligacja.
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pozycje</CardTitle>
        <CardDescription>
          Serię i datę zakupu można poprawić ręcznie. Data zakupu jest brana z transakcji kupna; każdy dzień zakupu musi
          być osobnym aktywem.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Aktywo</TableHead>
              <TableHead className="text-right">Ilość</TableHead>
              <TableHead>Seria</TableHead>
              <TableHead>Data zakupu</TableHead>
              <TableHead>Wykup</TableHead>
              <TableHead>Ostatni kurs</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.positions.map((p) => {
              const mismatches = checks[p.assetId]?.length ?? 0;
              return (
                <TableRow key={p.assetId}>
                  <TableCell>
                    <div className="-m-1 flex cursor-pointer items-center p-1" onClick={() => onOpen(p.assetId)}>
                      <TickerAvatar
                        symbol={p.symbol}
                        exchangeMic={p.exchangeMic}
                        instrumentType={p.instrumentType}
                        className="me-2 h-8 w-8"
                      />
                      <div className="flex flex-col">
                        <span className="font-semibold">{p.symbol}</span>
                        <span className="line-clamp-1 text-xs text-muted-foreground">{p.name}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">{p.quantity.toLocaleString("pl-PL")}</TableCell>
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
                  <TableCell>{p.bond?.maturity ?? "—"}</TableCell>
                  <TableCell>
                    {p.lastManual ? (
                      <>
                        {p.lastManual}
                        <div className="text-xs text-muted-foreground">
                          {p.lastManualPrice !== undefined ? pln(p.lastManualPrice) : ""}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="max-w-64">
                    {p.disabled ? (
                      <Badge variant="secondary">wyłączone</Badge>
                    ) : p.problem ? (
                      <span className="text-xs text-destructive">{p.problem}</span>
                    ) : (
                      <Badge variant={mismatches ? "warning-subtle" : "success-subtle"}>
                        {mismatches ? `różnice: ${mismatches}` : "OK"}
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
                      {p.disabled ? "Włącz" : "Wyłącz"}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function CouponsCard({ coupons, onAcknowledge }: { coupons: CouponNotice[]; onAcknowledge: (key: string) => void }) {
  if (!coupons.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Kupony COI do zapisania</CardTitle>
        <CardDescription>
          Wpłatę kuponu zapisz w Wealthfolio jako odsetki (INTEREST) w kwocie, która wpłynęła na konto (po podatku
          Belki, poza IKE/IKZE). Potem oznacz kupon jako zapisany.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {coupons.map((c) => (
          <div key={c.key} className="flex items-center justify-between gap-4 text-sm">
            <span>
              {c.symbol}: {c.day}, kupon za {c.period}. rok {pln(c.grosze / 100)} zł/szt., razem brutto{" "}
              {pln((c.grosze * c.quantity) / 100)} zł
            </span>
            <Button size="sm" variant="outline" onClick={() => onAcknowledge(c.key)}>
              Zapisane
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
        <CardTitle>Inflacja wpisana ręcznie</CardTitle>
        <CardDescription>
          Gdy GUS jeszcze nie opublikował wskaźnika, wpisz inflację r/r w % (np. 4,9). Puste pole usuwa wpis.
        </CardDescription>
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
  const unknown = [
    ...new Set(positions.filter((p) => p.problem?.startsWith("Nieznana seria") && p.series).map((p) => p.series!)),
  ];
  const [values, setValues] = useState<Record<string, { first: string; margin: string }>>({});
  if (!unknown.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Nowe serie</CardTitle>
        <CardDescription>
          Stopa w 1. roku i marża są w liście emisyjnym serii na obligacjeskarbowe.pl. Dla TOS marża nie ma znaczenia.
        </CardDescription>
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
                placeholder="1. rok %"
                value={v.first}
                onChange={(e) => set({ first: e.target.value })}
              />
              <Input
                className="h-8 w-24"
                placeholder="marża %"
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
                Zapisz
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
