import { Link, useParams } from "react-router-dom";
import { Logo } from "../App";
import { Icon } from "../components/Icon";
import { ErrorNote, PageSpinner } from "../components/ui";
import { Api, useLoad } from "../lib/api";

// Where the link in the WhatsApp welcome lands (/wa/<code>). Opening it is the
// whole confirmation: there is nothing to type or press, and no sign-in.
export function WhatsAppConfirmedPage() {
  const { code = "" } = useParams();
  const { data, error, loading } = useLoad(() => Api.confirmWhatsApp(code), [code]);
  if (loading) return <PageSpinner />;
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto max-w-sm px-5 pt-16 text-center">
        <div className="mb-10 flex justify-center">
          <Logo to="/" />
        </div>
        {data ? (
          <>
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-mint-soft text-3xl text-mint-dark">
              <Icon name="check" />
            </span>
            <h1 className="mt-5 text-[27px] font-black leading-tight tracking-tight text-navy">You're all set, {data.first}</h1>
            <p className="mt-2 text-muted">WhatsApp works. Your game reminders will come to that chat.</p>
          </>
        ) : (
          <ErrorNote message={error ?? "Couldn't confirm. Open the link again."} />
        )}
        <Link to="/app" className="mt-8 flex h-13 items-center justify-center rounded-full bg-royal px-6 font-bold text-white hover:bg-royal-dark">
          Open BH Padel
        </Link>
      </div>
    </div>
  );
}
