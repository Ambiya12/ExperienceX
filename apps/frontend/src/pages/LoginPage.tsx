import { useState } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../lib/api";
import { authApi } from "../features/auth/api";
import { useAuth } from "../features/auth/AuthProvider";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

const resetSchema = z.object({
  email: z.string().email("Enter a valid email address"),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type ResetFormValues = z.infer<typeof resetSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoggingIn } = useAuth();
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [feedback, setFeedback] = useState<string | null>(null);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const resetForm = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      email: "",
    },
  });

  const from = (location.state as { from?: string } | null)?.from;

  async function handleLogin(values: LoginFormValues) {
    setFeedback(null);

    try {
      const session = await login(values);
      const destination = session.user.role === "admin" ? "/admin" : from ?? "/app";
      navigate(destination, { replace: true });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Unable to sign in right now.";
      setFeedback(message);
    }
  }

  async function handleReset(values: ResetFormValues) {
    setFeedback(null);

    try {
      const response = await authApi.requestPasswordReset(values);
      setFeedback(
        response.resetTokenPreview
          ? `${response.message} Dev token preview: ${response.resetTokenPreview}`
          : response.message,
      );
      resetForm.reset();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Unable to request reset right now.";
      setFeedback(message);
    }
  }

  return (
    <section className="auth-card panel">
      <div className="stack-lg">
        <div>
          <p className="brand-eyebrow">Practice Portal</p>
          <h1 className="page-title">Secure access for appointments and schedule management</h1>
          <p className="page-copy">Sign in to manage consultations, review availability, and keep client bookings synchronized.</p>
        </div>

        <div className="segmented-control">
          <button
            type="button"
            className={`segmented-control__item${mode === "login" ? " is-active" : ""}`}
            onClick={() => setMode("login")}
          >
            Login
          </button>
          <button
            type="button"
            className={`segmented-control__item${mode === "reset" ? " is-active" : ""}`}
            onClick={() => setMode("reset")}
          >
            Reset password
          </button>
        </div>

        {feedback ? <div className="inline-feedback">{feedback}</div> : null}

        {mode === "login" ? (
          <form className="stack-md" onSubmit={loginForm.handleSubmit(handleLogin)}>
            <label className="field">
              <span className="field-label">Email address</span>
              <input className="input" type="email" autoComplete="email" {...loginForm.register("email")} />
              {loginForm.formState.errors.email ? <span className="field-error">{loginForm.formState.errors.email.message}</span> : null}
            </label>

            <label className="field">
              <span className="field-label">Password</span>
              <input className="input" type="password" autoComplete="current-password" {...loginForm.register("password")} />
              {loginForm.formState.errors.password ? (
                <span className="field-error">{loginForm.formState.errors.password.message}</span>
              ) : null}
            </label>

            <button type="submit" className="button button-primary button-block" disabled={isLoggingIn}>
              {isLoggingIn ? "Signing in..." : "Sign in"}
            </button>

            <Link className="button button-secondary button-block" to="/signup">
              Create client account
            </Link>
          </form>
        ) : (
          <form className="stack-md" onSubmit={resetForm.handleSubmit(handleReset)}>
            <label className="field">
              <span className="field-label">Email address</span>
              <input className="input" type="email" autoComplete="email" {...resetForm.register("email")} />
              {resetForm.formState.errors.email ? <span className="field-error">{resetForm.formState.errors.email.message}</span> : null}
            </label>

            <button type="submit" className="button button-primary button-block" disabled={resetForm.formState.isSubmitting}>
              {resetForm.formState.isSubmitting ? "Sending..." : "Request password reset"}
            </button>

            <Link className="button button-secondary button-block" to="/reset-password">
              I already have a reset token
            </Link>
          </form>
        )}

        <div className="panel panel-muted panel-tight">
          <p className="meta-label">Development starter account</p>
          <p className="page-copy page-copy-small">Use the seeded admin from `apps/api/.env.example` or create a client account through the API.</p>
        </div>
      </div>
    </section>
  );
}
