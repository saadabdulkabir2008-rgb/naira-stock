// Stops a failure in one part of the interface from blanking the whole page.
import { Component, type ErrorInfo, type ReactNode } from "react";
import BrandLogo from "./BrandLogo";
import { Link } from "../lib/router";
import { routes } from "../lib/config";

interface Props { children: ReactNode }
interface State { failed: boolean }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the browser's console for whoever is diagnosing the problem.
    console.error("The interface hit an error it could not recover from.", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="splash">
        <div className="splash__box" style={{ maxWidth: 520, textAlign: "center", padding: 24 }}>
          <BrandLogo />
          <div className="card" style={{ width: "100%", textAlign: "left" }}>
            <div className="card__body stack">
              <h1 style={{ fontSize: "var(--text-xl)" }}>Something went wrong</h1>
              <p className="muted small">This part of the application hit an error. Nothing you had saved has been lost. Reloading usually clears it; if it keeps happening, tell us what you were doing.</p>
              <div className="cluster">
                <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Reload the page</button>
                <Link to={routes.home} className="btn btn--secondary">Go to the home page</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
