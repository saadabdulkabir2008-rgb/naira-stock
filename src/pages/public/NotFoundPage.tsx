// Shown for any address the application does not know.
import { Compass } from "lucide-react";
import { Link } from "../../lib/router";
import { routes } from "../../lib/config";
import { EmptyState } from "../../components/ui";
import { PublicLayout } from "./PublicLayout";

export default function NotFoundPage() {
  return (
    <PublicLayout>
      <section className="section">
        <div className="container" style={{ maxWidth: 760 }}>
          <EmptyState
            icon={<Compass size={24} />}
            title="We could not find that page"
            description="The address may be mistyped, or the page may have moved. These links may help instead."
            action={
              <div className="cluster" style={{ justifyContent: "center" }}>
                <Link to={routes.home} className="btn btn--primary">Home page</Link>
                <Link to={routes.programme} className="btn btn--secondary">The programme</Link>
                <Link to={routes.login} className="btn btn--secondary">Sign in</Link>
              </div>
            }
          />
        </div>
      </section>
    </PublicLayout>
  );
}
