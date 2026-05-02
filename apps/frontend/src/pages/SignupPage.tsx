import { useState } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../lib/api";
import { useAuth } from "../features/auth/AuthProvider";

const signupSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(12, "Use at least 12 characters"),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  timezone: z.string().trim().min(1, "Enter your timezone").max(100),
});

type SignupFormValues = z.infer<typeof signupSchema>;

export function SignupPage() {
  const navigate = useNavigate();
  const { signup, isSigningUp } = useAuth();
  const [feedback, setFeedback] = useState<string | null>(null);

  const signupForm = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      email: "",
      password: "",
      firstName: "",
      lastName: "",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    },
  });

  async function handleSignup(values: SignupFormValues) {
    setFeedback(null);

    try {
      const payload = {
        email: values.email,
        password: values.password,
        timezone: values.timezone,
      } as const;

      const firstName = values.firstName?.trim();
      const lastName = values.lastName?.trim();

      await signup({
        ...payload,
        ...(firstName ? { firstName } : {}),
        ...(lastName ? { lastName } : {}),
      });
      navigate("/app", { replace: true });
    } catch (error) {
      setFeedback(error instanceof ApiError ? error.message : "Unable to create your account right now.");
    }
  }

  return (
    <section className="auth-card panel">
      <div className="stack-lg">
        <div>
          <p className="brand-eyebrow">Practice Portal</p>
          <h1 className="page-title">Create a secure client account</h1>
          <p className="page-copy">Set up your account to view availability, manage bookings, and access consultation details securely.</p>
        </div>

        {feedback ? <div className="inline-feedback">{feedback}</div> : null}

        <form className="stack-md" onSubmit={signupForm.handleSubmit(handleSignup)}>
          <label className="field">
            <span className="field-label">Email address</span>
            <input className="input" type="email" autoComplete="email" {...signupForm.register("email")} />
            {signupForm.formState.errors.email ? <span className="field-error">{signupForm.formState.errors.email.message}</span> : null}
          </label>

          <label className="field">
            <span className="field-label">Password</span>
            <input className="input" type="password" autoComplete="new-password" {...signupForm.register("password")} />
            {signupForm.formState.errors.password ? <span className="field-error">{signupForm.formState.errors.password.message}</span> : null}
          </label>

          <div className="form-grid">
            <label className="field">
              <span className="field-label">First name</span>
              <input className="input" autoComplete="given-name" {...signupForm.register("firstName")} />
            </label>

            <label className="field">
              <span className="field-label">Last name</span>
              <input className="input" autoComplete="family-name" {...signupForm.register("lastName")} />
            </label>
          </div>

          <label className="field">
            <span className="field-label">Timezone</span>
            <input className="input" autoComplete="off" {...signupForm.register("timezone")} />
            {signupForm.formState.errors.timezone ? <span className="field-error">{signupForm.formState.errors.timezone.message}</span> : null}
          </label>

          <button type="submit" className="button button-primary button-block" disabled={isSigningUp}>
            {isSigningUp ? "Creating account..." : "Create account"}
          </button>
        </form>

        <div className="cluster">
          <p className="page-copy page-copy-small">Already have an account?</p>
          <Link className="button button-secondary" to="/login">
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}
