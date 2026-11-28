import React from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const msg = error?.message || "";
    const isChunkError =
      /dynamically imported module|loading chunk|failed to fetch/i.test(msg);
    return { hasError: true, isChunkError };
  }

  componentDidCatch(error: Error) {
    console.error("Application error boundary caught an error:", error);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, isChunkError: false });
    window.location.href = "/";
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 space-y-4 text-center border border-border">
            <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
            <h1 className="text-xl font-semibold">
              {this.state.isChunkError
                ? "Could not load this page"
                : "Something went wrong"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {this.state.isChunkError
                ? "A new version of the app may be available or your connection was interrupted. Reload to continue."
                : "An unexpected error occurred while displaying this view."}
            </p>
            <div className="flex flex-wrap gap-2 justify-center pt-2">
              <Button onClick={this.handleReload} className="gap-2">
                <RotateCcw className="h-4 w-4" />
                Reload
              </Button>
              <Button variant="outline" onClick={this.handleGoHome} className="gap-2">
                <Home className="h-4 w-4" />
                Go Home
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
