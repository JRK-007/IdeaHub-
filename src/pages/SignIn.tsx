import { SignIn as ClerkSignIn } from "@clerk/clerk-react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { motion } from "framer-motion";
import { authAppearance } from "@/lib/authAppearance";
import { RoleChooser, ROLE_OPTIONS, persistPendingRole } from "@/components/auth/RoleChooser";
import { useEffect } from "react";


const SignIn = () => {
  const [params] = useSearchParams();
  const role = params.get("role");
  const roleMeta = ROLE_OPTIONS.find((r) => r.key === role);

  useEffect(() => {
    if (roleMeta) persistPendingRole(roleMeta.key);
  }, [roleMeta]);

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
            to={roleMeta ? "/sign-in" : "/"}
            className="inline-flex items-center gap-2 mb-6 px-3 py-2 rounded-lg text-sm font-semibold hover:bg-white/5 transition-colors"
            style={{ color: "#D1D5DB" }}
            aria-label={roleMeta ? "Choose different role" : "Back to home"}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {roleMeta ? "Choose different role" : "Back to Home"}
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

          <h1 className="text-4xl font-bold text-center mb-3" style={{ color: "#FFFFFF" }}>
            {roleMeta ? `Sign in as ${roleMeta.label}` : "Welcome Back"}
          </h1>
          <p className="text-center text-base font-medium" style={{ color: "#D1D5DB" }}>
            {roleMeta ? roleMeta.hint : "Choose how you're joining IdeaHub+"}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut", delay: 0.05 }}
          className="auth-card p-6 sm:p-8"
        >
          {roleMeta ? (
            <ClerkSignIn
              appearance={authAppearance}
              fallbackRedirectUrl="/profile"
              signUpUrl={`/sign-up?role=${roleMeta.key}`}
            />
          ) : (
            <RoleChooser mode="sign-in" />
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

