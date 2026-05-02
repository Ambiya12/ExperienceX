import { useState } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";

import { authApi } from "../features/auth/api";
import { useAuth } from "../features/auth/AuthProvider";
import { ApiError } from "../lib/api";

const resetConfirmSchema = z.object({
  token: z.string().min(1, "Enter the reset token"),
  newPassword: z.string().min(12, "Use at least 12 characters"),
});

type ResetConfirmFormValues = z.infer<typeof resetConfirmSchema>;

export function ResetPasswordConfirmPage() {
  const { csrfToken } = useAuth();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const form = useForm<ResetConfirmFormValues>({
    resolver: zodResolver(resetConfirmSchema),
    defaultValues: {
      token: "",
      newPassword: "",
    },
  });

  async function handleSubmit(values: ResetConfirmFormValues) {
    setFeedback(null);

    try {
      const response = await authApi.confirmPasswordReset(values, csrfToken);
      setFeedback(response.message);
      setIsSubmitted(true);
      form.reset();
    } catch (error) {
      setFeedback(error instanceof ApiError ? error.message : "Unable to reset your password right now.");
    }
  }

  return (
    <section className="auth-card panel">
      <div className="stack-lg">
        <div>
          <p className="brand-eyebrow">Practice Portal</p>
          <h1 className="page-title">Set a new password</h1>
          <p className="page-copy">Enter the reset token you received and choose a new password for your account.</p>
        </div>

        {feedback ? <div className={`inline-feedback${isSubmitted ? "" : " inline-feedback-error"}`}>{feedback}</div> : null}

        <form className="stack-md" onSubmit={form.handleSubmit(handleSubmit)}>
          <label className="field">
            <span className="field-label">Reset token</span>
            <input className="input" autoComplete="one-time-code" {...form.register("token")} />
            {form.formState.errors.token ? <span className="field-error">{form.formState.errors.token.message}</span> : null}
          </label>

          <label className="field">
            <span className="field-label">New password</span>
            <input className="input" type="password" autoComplete="new-password" {...form.register("newPassword")} />
            {form.formState.errors.newPassword ? <span className="field-error">{form.formState.errors.newPassword.message}</span> : null}
          </label>

          <button type="submit" className="button button-primary button-block" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Updating password..." : "Update password"}
          </button>
        </form>

        <Link className="button button-secondary" to="/login">
          Return to sign in
        </Link>
      </div>
    </section>
  );
}
