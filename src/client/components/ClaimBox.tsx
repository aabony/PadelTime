import { Link } from "react-router-dom";
import { SignInSteps } from "./SignInSteps";
import { Button, Card } from "./ui";

/** The one thing to do on the claim page: sign in, or look over the profile that opened. */
export function ClaimBox({ code, you, signedIn, onStart }: { code: string; you: boolean; signedIn: boolean; onStart: () => void }) {
  // Asks for what's missing, or shows the whole profile to look over. New people sign up there.
  const profile = `/activate?next=${encodeURIComponent(`/join/${code}`)}`;
  return (
    <Card className="shadow-lg">
      {signedIn ? (
        <>
          <h2 className="text-xl font-black text-navy">{you ? "We found you" : "You're signed in"}</h2>
          <p className="mb-4 mt-1 text-help">{you ? "Your points are yours. Now check your profile." : "Now check your profile."}</p>
          <Link to={profile} onClick={onStart} className="block">
            <Button className="w-full" size="lg">
              Check my profile
            </Button>
          </Link>
        </>
      ) : (
        <SignInSteps
          compact
          onSignedIn={() => {
            // A full page load, so the app starts out signed in.
            onStart();
            window.location.assign(profile);
          }}
        />
      )}
    </Card>
  );
}
