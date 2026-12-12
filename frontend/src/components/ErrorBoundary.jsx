import { Component } from "react";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error("NagrikX UI recovery caught error:", error?.message || error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: 24,
            background: "#F8F7FE",
            color: "#2B1E68",
            textAlign: "center",
            fontFamily: "Plus Jakarta Sans, sans-serif",
          }}
        >
          <div
            style={{
              maxWidth: 440,
              background: "#FFFFFF",
              border: "1px solid #DFDBF4",
              borderRadius: 18,
              padding: 28,
            }}
          >
            <h2 style={{ margin: "0 0 8px" }}>Something went wrong</h2>
            <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "#5B5374" }}>
              NagrikX encountered an unexpected view error. Reloading restores your workspace safely.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="button button-primary"
                onClick={() => window.location.assign("/")}
              >
                Return to Home
              </button>
              <button
                type="button"
                className="button button-outline"
                onClick={() => window.location.reload()}
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
