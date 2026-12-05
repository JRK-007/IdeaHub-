import { SignIn as ClerkSignIn, useUser } from "@clerk/react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { authAppearance } from "@/lib/authAppearance";

const SignIn = () => {
  const { isLoaded, isSignedIn } = useUser();

  if (isLoaded && isSignedIn) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="auth-page flex flex-col">
      <div className="relative z-10 w-full max-w-md mx-auto flex-1 flex flex-col justify-center py-12 px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="mb-8"
        >
          <Link
            to="/"
            className="inline-flex items-center gap-2 mb-6 px-3 py-2 rounded-lg text-sm font-semibold hover:bg-white/5 transition-colors"
            style={{ color: "#D1D5DB" }}
            aria-label="Back to home"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Home
          </Link>

          <div className="flex items-center justify-center gap-3 mb-6">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-lg shadow-lg"
              style={{
                backgroundImage: "linear-gradient(135deg, #F97316, #EA580C)",
                color: "#FFFFFF",
                boxShadow: "0 8px 24px -8px rgba(249,115,22,0.6)",
              }}
              aria-hidden="true"
            >
              I+
            </div>
            <span className="text-xl font-bold" style={{ color: "#FFFFFF" }}>
              IdeaHub+
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold text-center mb-2" style={{ color: "#FFFFFF" }}>
            Sign in to IdeaHub+
          </h1>
          <p className="text-center text-sm sm:text-base font-medium" style={{ color: "#D1D5DB" }}>
            Continue straight to your workspace
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut", delay: 0.05 }}
          className="auth-card p-6 sm:p-8"
        >
          {!isLoaded ? (
            <div className="flex items-center justify-center py-12 gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking session…
            </div>
          ) : (
            <ClerkSignIn
              appearance={authAppearance}
              fallbackRedirectUrl="/"
              signUpUrl="/sign-up"
            />
          )}
        </motion.div>

        <p className="text-center text-xs mt-6" style={{ color: "#C5CAD5" }}>
          Protected by industry-standard encryption. Your data stays private.
        </p>
      </div>
    </div>
  );
};

export default SignIn;
