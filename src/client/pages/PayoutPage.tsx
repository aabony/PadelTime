import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Api, useLoad } from "../lib/api";
import { validatePayout, venmoLink, zelleLink } from "../../shared/payments";
import type { PayoutDetails } from "../../shared/payments";
import { formatPhone } from "../../shared/phone";
import { Button, Card, ErrorNote, Field, Input, PageSpinner } from "../components/ui";
import { ZelleCode } from "../components/ZelleCode";
import { safeNext } from "./ProfilePage";

/** Where the organizer is paid. Filled in once, used by every night they create. */
export function PayoutPage() {
  const { data, error, loading } = useLoad(() => Api.payout(), []);
  if (loading) return <PageSpinner />;
  if (error || !data) return <ErrorNote message={error ?? "Couldn't load"} />;
  return <PayoutForm initial={data} />;
}

function PayoutForm({ initial }: { initial: PayoutDetails }) {
  const [params] = useSearchParams();
  const next = params.get("next");
  const navigate = useNavigate();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState({
    venmo: initial.venmo ? `@${initial.venmo}` : "",
    zelleEmail: initial.zelleEmail ?? "",
    zellePhone: initial.zellePhone ? formatPhone(initial.zellePhone) : "",
    zelleName: initial.zelleName ?? "",
  });
  const zelle = zelleLink(saved);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePayout(form);
    if (!check.ok) return setError(check.error);
    setBusy(true);
    setError(null);
    try {
      setSaved(await Api.savePayout(form));
      setDone(true);
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof typeof form, placeholder: string) => (
    <Input
      value={form[key]}
      placeholder={placeholder}
      autoCapitalize={key === "zelleName" ? "words" : "none"}
      autoCorrect="off"
      spellCheck={false}
      onChange={(e) => {
        setForm({ ...form, [key]: e.target.value });
        setDone(false);
        setError(null);
      }}
    />
  );
  const test = "inline-flex h-11 items-center rounded-full bg-royal-soft px-4 text-sm font-bold text-royal hover:bg-royal-soft-2";

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="px-1">
        <h1 className="text-2xl font-black tracking-tight text-navy">Payment Settings</h1>
        <p className="mt-1 text-sm text-muted">Fill this in once. Every night you create uses it. Leave Venmo or Zelle blank to hide it.</p>
      </div>
      <Card>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Field label="Venmo username">{field("venmo", "@username")}</Field>
          <Field label="Zelle email">{field("zelleEmail", "name@email.com")}</Field>
          <Field label="Zelle phone number" hint="Fill in the ones your bank has for your Zelle: email, phone, or both.">
            {field("zellePhone", "(305) 555-0100")}
          </Field>
          <Field label="Name on your Zelle" hint="Players see this in their bank app, so they know it's you.">
            {field("zelleName", "First and last name")}
          </Field>
          <ErrorNote message={error} />
          <Button className="w-full" size="lg" busy={busy} type="submit">
            {done ? "Saved" : "Save"}
          </Button>
        </form>
      </Card>
      {(saved.venmo || zelle) && (
        <Card>
          <h2 className="text-lg font-black text-navy">Check that it goes to you</h2>
          <p className="mt-1 text-sm text-muted">Open these on your phone. They're what players use, and nothing is sent unless you send it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {saved.venmo && (
              <a className={test} href={venmoLink(saved.venmo, 100, "BH Padel test")} target="_blank" rel="noreferrer">
                Test Venmo
              </a>
            )}
            {zelle && (
              <a className={test} href={zelle} target="_blank" rel="noreferrer">
                Test Zelle
              </a>
            )}
          </div>
          {zelle && (
            <div className="mt-4 flex items-center gap-3 border-t border-line pt-4">
              <ZelleCode link={zelle} className="size-44 shrink-0" />
              <p className="text-sm text-muted">Your Zelle® code, for players on a computer. It does the same as the one in your bank's app.</p>
            </div>
          )}
        </Card>
      )}
      {done && next && (
        <Button variant="outline" className="w-full" onClick={() => navigate(safeNext(next, "/app"))}>
          Back to the session
        </Button>
      )}
    </div>
  );
}
