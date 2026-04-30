import { useEffect, useMemo } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { adminApi } from "../features/admin/api";
import { availabilityApi } from "../features/availability/api";
import { useAuth } from "../features/auth/AuthProvider";
import { formatDateTime } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

const ruleSchema = z.object({
  practitionerId: z.string().uuid(),
  timezone: z.string().min(1),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startLocal: z.string().regex(/^\d{2}:\d{2}$/),
  endLocal: z.string().regex(/^\d{2}:\d{2}$/),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slotGranularityMins: z.coerce.number().int().positive().max(120),
});

const exceptionSchema = z.object({
  practitionerId: z.string().uuid(),
  exceptionType: z.enum(["unavailable", "extraAvailability"]),
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  endsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  reason: z.string().optional(),
});

type RuleFormValues = z.infer<typeof ruleSchema>;
type ExceptionFormValues = z.infer<typeof exceptionSchema>;

const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function toDateTimeLocalValue(value: Date) {
  const offset = value.getTimezoneOffset();
  const local = new Date(value.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function fromDateTimeLocalValue(value: string) {
  return new Date(value).toISOString();
}

export function AdminSchedulePage() {
  const queryClient = useQueryClient();
  const { csrfToken } = useAuth();

  const practitionersQuery = useQuery({
    queryKey: queryKeys.practitioners,
    queryFn: availabilityApi.getPractitioners,
  });

  const rulesQuery = useQuery({
    queryKey: queryKeys.availabilityRules(),
    queryFn: () => adminApi.getAvailabilityRules(),
  });

  const exceptionsQuery = useQuery({
    queryKey: queryKeys.availabilityExceptions(),
    queryFn: () => adminApi.getAvailabilityExceptions(),
  });

  const defaultPractitionerId = practitionersQuery.data?.[0]?.id ?? "";
  const defaultTimezone = practitionersQuery.data?.[0]?.timezone ?? "UTC";

  const ruleForm = useForm<RuleFormValues>({
    resolver: zodResolver(ruleSchema),
    values: {
      practitionerId: defaultPractitionerId,
      timezone: defaultTimezone,
      dayOfWeek: 1,
      startLocal: "09:00",
      endLocal: "17:00",
      effectiveFrom: new Date().toISOString().slice(0, 10),
      slotGranularityMins: 30,
    },
  });

  const exceptionForm = useForm<ExceptionFormValues>({
    resolver: zodResolver(exceptionSchema),
    values: {
      practitionerId: defaultPractitionerId,
      exceptionType: "unavailable",
      startsAt: toDateTimeLocalValue(new Date()),
      endsAt: toDateTimeLocalValue(new Date(Date.now() + 60 * 60 * 1000)),
      reason: "",
    },
  });

  useEffect(() => {
    if (!defaultPractitionerId) {
      return;
    }

    ruleForm.reset({
      practitionerId: defaultPractitionerId,
      timezone: defaultTimezone,
      dayOfWeek: 1,
      startLocal: "09:00",
      endLocal: "17:00",
      effectiveFrom: new Date().toISOString().slice(0, 10),
      slotGranularityMins: 30,
    });

    exceptionForm.reset({
      practitionerId: defaultPractitionerId,
      exceptionType: "unavailable",
      startsAt: toDateTimeLocalValue(new Date()),
      endsAt: toDateTimeLocalValue(new Date(Date.now() + 60 * 60 * 1000)),
      reason: "",
    });
  }, [defaultPractitionerId, defaultTimezone, exceptionForm, ruleForm]);

  const createRuleMutation = useMutation({
    mutationFn: (values: RuleFormValues) => adminApi.createAvailabilityRule(values, csrfToken),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityRules() });
      ruleForm.reset({
        practitionerId: defaultPractitionerId,
        timezone: defaultTimezone,
        dayOfWeek: 1,
        startLocal: "09:00",
        endLocal: "17:00",
        effectiveFrom: new Date().toISOString().slice(0, 10),
        slotGranularityMins: 30,
      });
    },
  });

  const createExceptionMutation = useMutation({
    mutationFn: (values: ExceptionFormValues) =>
      adminApi.createAvailabilityException(
        {
          practitionerId: values.practitionerId,
          exceptionType: values.exceptionType,
          startsAt: fromDateTimeLocalValue(values.startsAt),
          endsAt: fromDateTimeLocalValue(values.endsAt),
          reason: values.reason?.trim() ? values.reason.trim() : null,
        },
        csrfToken,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityExceptions() });
      exceptionForm.reset({
        practitionerId: defaultPractitionerId,
        exceptionType: "unavailable",
        startsAt: toDateTimeLocalValue(new Date()),
        endsAt: toDateTimeLocalValue(new Date(Date.now() + 60 * 60 * 1000)),
        reason: "",
      });
    },
  });

  const groupedRules = useMemo(() => {
    return (rulesQuery.data ?? []).slice().sort((left, right) => left.dayOfWeek - right.dayOfWeek);
  }, [rulesQuery.data]);

  if (practitionersQuery.isLoading || rulesQuery.isLoading || exceptionsQuery.isLoading) {
    return <PageSpinner label="Loading schedule editor..." />;
  }

  if (practitionersQuery.isError || rulesQuery.isError || exceptionsQuery.isError) {
    return <InlineError message="Unable to load schedule data." actionLabel="Retry" onAction={() => {
      void practitionersQuery.refetch();
      void rulesQuery.refetch();
      void exceptionsQuery.refetch();
    }} />;
  }

  const practitioners = practitionersQuery.data ?? [];
  const exceptions = exceptionsQuery.data ?? [];

  return (
    <div className="stack-xl">
      <section className="split-panel panel">
        <div className="stack-md">
          <p className="meta-label">Admin schedule editor</p>
          <h1 className="page-title">Maintain recurring availability and exceptions</h1>
          <p className="page-copy">Recurring rules define normal bookable windows. Exceptions add one-off blocks or extra openings that the server applies during slot generation.</p>
        </div>

        <div className="panel panel-muted stack-sm">
          <p className="meta-label">Coverage</p>
          <h2 className="card-title">{groupedRules.length} active weekly rules</h2>
          <p className="page-copy page-copy-small">{exceptions.length} availability exceptions currently configured.</p>
        </div>
      </section>

      <section className="content-grid admin-schedule-grid">
        <div className="panel stack-lg">
          <div className="section-header">
            <div>
              <p className="meta-label">Recurring rules</p>
              <h2 className="section-title">Weekly templates</h2>
            </div>
          </div>

          <div className="schedule-board">
            {groupedRules.map((rule) => (
              <article key={rule.id} className="schedule-row">
                <div>
                  <h3 className="card-title">{weekdayNames[rule.dayOfWeek] ?? "Unknown"}</h3>
                  <p className="page-copy page-copy-small">{rule.startLocal} - {rule.endLocal} · {rule.slotGranularityMins} min intervals</p>
                </div>
                <StatusBadge tone={rule.isActive ? "success" : "muted"}>{rule.isActive ? "active" : "inactive"}</StatusBadge>
              </article>
            ))}
          </div>

          <form className="panel panel-muted stack-md" onSubmit={ruleForm.handleSubmit((values) => void createRuleMutation.mutateAsync(values))}>
            <div>
              <p className="meta-label">Add recurring rule</p>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Practitioner</span>
                <select className="input" {...ruleForm.register("practitionerId")}>
                  {practitioners.map((practitioner) => (
                    <option key={practitioner.id} value={practitioner.id}>{practitioner.displayName}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Timezone</span>
                <input className="input" {...ruleForm.register("timezone")} />
              </label>

              <label className="field">
                <span className="field-label">Weekday</span>
                <select className="input" {...ruleForm.register("dayOfWeek")}>
                  {weekdayNames.map((label, index) => (
                    <option key={label} value={index}>{label}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Start</span>
                <input className="input" type="time" {...ruleForm.register("startLocal")} />
              </label>

              <label className="field">
                <span className="field-label">End</span>
                <input className="input" type="time" {...ruleForm.register("endLocal")} />
              </label>

              <label className="field">
                <span className="field-label">Effective from</span>
                <input className="input" type="date" {...ruleForm.register("effectiveFrom")} />
              </label>

              <label className="field">
                <span className="field-label">Slot interval</span>
                <input className="input" type="number" min={15} step={15} {...ruleForm.register("slotGranularityMins")} />
              </label>
            </div>

            <button type="submit" className="button button-primary" disabled={createRuleMutation.isPending}>
              {createRuleMutation.isPending ? "Saving rule..." : "Save recurring rule"}
            </button>
          </form>
        </div>

        <div className="stack-lg">
          <section className="panel stack-md">
            <div className="section-header">
              <div>
                <p className="meta-label">Exceptions</p>
                <h2 className="section-title">Blocks and special openings</h2>
              </div>
            </div>

            <div className="list-grid">
              {exceptions.map((exception) => (
                <article key={exception.id} className="list-card compact">
                  <div className="list-card__header">
                    <h3 className="card-title">{exception.exceptionType === "unavailable" ? "Blocked time" : "Extra availability"}</h3>
                    <StatusBadge tone={exception.exceptionType === "unavailable" ? "warning" : "accent"}>{exception.exceptionType}</StatusBadge>
                  </div>
                  <p className="page-copy page-copy-small">{formatDateTime(exception.startsAt)} to {formatDateTime(exception.endsAt)}</p>
                  {exception.reason ? <p className="page-copy page-copy-small">{exception.reason}</p> : null}
                </article>
              ))}
            </div>
          </section>

          <section className="panel panel-muted stack-md">
            <div>
              <p className="meta-label">Add exception</p>
            </div>

            <form className="stack-md" onSubmit={exceptionForm.handleSubmit((values) => void createExceptionMutation.mutateAsync(values))}>
              <label className="field">
                <span className="field-label">Practitioner</span>
                <select className="input" {...exceptionForm.register("practitionerId")}>
                  {practitioners.map((practitioner) => (
                    <option key={practitioner.id} value={practitioner.id}>{practitioner.displayName}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Exception type</span>
                <select className="input" {...exceptionForm.register("exceptionType")}>
                  <option value="unavailable">Unavailable</option>
                  <option value="extraAvailability">Extra availability</option>
                </select>
              </label>

              <label className="field">
                <span className="field-label">Starts at</span>
                <input className="input" type="datetime-local" {...exceptionForm.register("startsAt")} />
              </label>

              <label className="field">
                <span className="field-label">Ends at</span>
                <input className="input" type="datetime-local" {...exceptionForm.register("endsAt")} />
              </label>

              <label className="field">
                <span className="field-label">Reason</span>
                <input className="input" {...exceptionForm.register("reason")} />
              </label>

              <button type="submit" className="button button-primary" disabled={createExceptionMutation.isPending}>
                {createExceptionMutation.isPending ? "Saving exception..." : "Save exception"}
              </button>
            </form>
          </section>
        </div>
      </section>
    </div>
  );
}
