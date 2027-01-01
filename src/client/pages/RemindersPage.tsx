import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { RemindersCard, WhatsAppName } from "../components/RemindersCard";
import { EmptyState, ErrorNote, PageSpinner } from "../components/ui";
import { Api, useLoad } from "../lib/api";
import { fmtDateTime } from "../lib/format";

/** Organizers: the reminders of every upcoming night they run, in one place. */
export function RemindersPage() {
  const { data, error, loading } = useLoad(() => Api.reminderNights(), []);
  if (loading) return <PageSpinner />;
  return (
    <div className="space-y-5">
      <div>
        <Link to="/app" className="text-xs font-bold uppercase tracking-wider text-muted hover:text-royal">
          <Icon name="back" /> Home
        </Link>
        <h1 className="text-2xl font-black tracking-tight text-navy">Reminders</h1>
        <p className="text-sm text-muted">WhatsApp messages to the players of your upcoming games.</p>
      </div>
      <ErrorNote message={error} />
      <WhatsAppName />
      {data?.nights.length === 0 && <EmptyState title="No upcoming games" hint="Create a game and its reminders show up here." />}
      {data?.nights.map((n) => (
        <RemindersCard
          key={n.id}
          night={n}
          title={
            <Link to={`/app/sessions/${n.id}`} className="block hover:text-royal">
              {n.name}
              <span className="block text-sm font-semibold text-muted">{fmtDateTime(n.startsAt)}</span>
            </Link>
          }
        />
      ))}
    </div>
  );
}
