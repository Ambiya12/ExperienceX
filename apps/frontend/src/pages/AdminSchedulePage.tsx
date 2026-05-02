import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { adminApi, type AvailabilityException, type AvailabilityRule, type CreateAvailabilityExceptionPayload, type CreateAvailabilityRulePayload } from "../features/admin/api";
import { availabilityApi } from "../features/availability/api";
import { useAuth } from "../features/auth/AuthProvider";
import { formatDateTime, fromDateTimeLocalValue, toDateTimeLocalValue } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

const ruleSchema = z.object({
  practitionerId: z.string().uuid(),
  timezone: z.string().min(1),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startLocal: z.string().regex(/^\d{2}:\d{2}$/),
  endLocal: z.string().regex(/^\d{2}:\d{2}$/),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional(),
  slotGranularityMins: z.coerce.number().int().positive().max(120),
  isActive: z.boolean().default(true),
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

function getTodayDateValue() {
  return new Date().toISOString().slice(0, 10);
}

function buildDefaultRule(practitionerId: string, timezone: string): RuleFormValues {
  return {
    practitionerId,
    timezone,
    dayOfWeek: 1,
    startLocal: "09:00",
    endLocal: "17:00",
    effectiveFrom: getTodayDateValue(),
    effectiveTo: "",
    slotGranularityMins: 30,
    isActive: true,
  };
}

function buildDefaultException(practitionerId: string, timezone: string): ExceptionFormValues {
  const now = new Date();
  return {
    practitionerId,
    exceptionType: "unavailable",
    startsAt: toDateTimeLocalValue(now, timezone),
    endsAt: toDateTimeLocalValue(new Date(now.getTime() + 60 * 60 * 1000), timezone),
    reason: "",
  };
}

function buildRulePayload(values: RuleFormValues): CreateAvailabilityRulePayload {
  return {
    practitionerId: values.practitionerId,
    timezone: values.timezone,
    dayOfWeek: values.dayOfWeek,
    startLocal: values.startLocal,
    endLocal: values.endLocal,
    effectiveFrom: values.effectiveFrom,
    effectiveTo: values.effectiveTo?.trim() ? values.effectiveTo : null,
    slotGranularityMins: values.slotGranularityMins,
    isActive: values.isActive,
  };
}

function buildExceptionPayload(values: ExceptionFormValues, timezone: string): CreateAvailabilityExceptionPayload {
  return {
    practitionerId: values.practitionerId,
    exceptionType: values.exceptionType,
    startsAt: fromDateTimeLocalValue(values.startsAt, timezone),
    endsAt: fromDateTimeLocalValue(values.endsAt, timezone),
    reason: values.reason?.trim() ? values.reason.trim() : null,
  };
}

function RuleEditor({
  practitioners,
  initialValues,
  submitLabel,
  pendingLabel,
  isPending,
  onSubmit,
  onCancel,
}: {
  practitioners: Array<{ id: string; displayName: string; timezone: string }>;
  initialValues: RuleFormValues;
  submitLabel: string;
  pendingLabel: string;
  isPending: boolean;
  onSubmit: (values: RuleFormValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const form = useForm<RuleFormValues>({
    resolver: zodResolver(ruleSchema),
    defaultValues: initialValues,
  });

  const practitionerId = form.watch("practitionerId");

  useEffect(() => {
    form.reset(initialValues);
  }, [form, initialValues]);

  useEffect(() => {
    const practitioner = practitioners.find((item) => item.id === practitionerId);
    if (practitioner) {
      form.setValue("timezone", practitioner.timezone, { shouldDirty: true });
    }
  }, [form, practitionerId, practitioners]);

  return (
    <form className="stack-md" onSubmit={form.handleSubmit((values) => void onSubmit(values))}>
      <div className="form-grid">
        <label className="field">
          <span className="field-label">Practitioner</span>
          <select className="input" {...form.register("practitionerId")}>
            {practitioners.map((practitioner) => (
              <option key={practitioner.id} value={practitioner.id}>{practitioner.displayName}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Timezone</span>
          <input className="input" {...form.register("timezone")} />
        </label>

        <label className="field">
          <span className="field-label">Weekday</span>
          <select className="input" {...form.register("dayOfWeek")}>
            {weekdayNames.map((label, index) => (
              <option key={label} value={index}>{label}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Start</span>
          <input className="input" type="time" {...form.register("startLocal")} />
        </label>

        <label className="field">
          <span className="field-label">End</span>
          <input className="input" type="time" {...form.register("endLocal")} />
        </label>

        <label className="field">
          <span className="field-label">Effective from</span>
          <input className="input" type="date" {...form.register("effectiveFrom")} />
        </label>

        <label className="field">
          <span className="field-label">Effective to</span>
          <input className="input" type="date" {...form.register("effectiveTo")} />
        </label>

        <label className="field">
          <span className="field-label">Slot interval</span>
          <input className="input" type="number" min={15} step={15} {...form.register("slotGranularityMins")} />
        </label>

        <label className="field checkbox-field">
          <span className="field-label">Rule status</span>
          <span className="cluster">
            <input type="checkbox" {...form.register("isActive")} />
            <span className="page-copy page-copy-small">Active</span>
          </span>
        </label>
      </div>

      <div className="cluster">
        <button type="submit" className="button button-primary" disabled={isPending}>
          {isPending ? pendingLabel : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="button button-secondary" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

function ExceptionEditor({
  practitioners,
  initialValues,
  submitLabel,
  pendingLabel,
  isPending,
  onSubmit,
  onCancel,
}: {
  practitioners: Array<{ id: string; displayName: string; timezone: string }>;
  initialValues: ExceptionFormValues;
  submitLabel: string;
  pendingLabel: string;
  isPending: boolean;
  onSubmit: (values: ExceptionFormValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const form = useForm<ExceptionFormValues>({
    resolver: zodResolver(exceptionSchema),
    defaultValues: initialValues,
  });

  const practitionerId = form.watch("practitionerId");
  const selectedTimezone = practitioners.find((item) => item.id === practitionerId)?.timezone ?? "UTC";

  useEffect(() => {
    form.reset(initialValues);
  }, [form, initialValues]);

  return (
    <form className="stack-md" onSubmit={form.handleSubmit((values) => void onSubmit(values))}>
      <label className="field">
        <span className="field-label">Practitioner</span>
        <select className="input" {...form.register("practitionerId")}>
          {practitioners.map((practitioner) => (
            <option key={practitioner.id} value={practitioner.id}>{practitioner.displayName}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span className="field-label">Exception type</span>
        <select className="input" {...form.register("exceptionType")}>
          <option value="unavailable">Unavailable</option>
          <option value="extraAvailability">Extra availability</option>
        </select>
      </label>

      <label className="field">
        <span className="field-label">Starts at</span>
        <input className="input" type="datetime-local" {...form.register("startsAt")} />
      </label>

      <label className="field">
        <span className="field-label">Ends at</span>
        <input className="input" type="datetime-local" {...form.register("endsAt")} />
      </label>

      <label className="field">
        <span className="field-label">Reason</span>
        <input className="input" {...form.register("reason")} />
      </label>

      <p className="page-copy page-copy-small">Times are interpreted in {selectedTimezone}.</p>

      <div className="cluster">
        <button type="submit" className="button button-primary" disabled={isPending}>
          {isPending ? pendingLabel : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="button button-secondary" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

function toRuleFormValues(rule: AvailabilityRule): RuleFormValues {
  return {
    practitionerId: rule.practitionerId,
    timezone: rule.timezone,
    dayOfWeek: rule.dayOfWeek,
    startLocal: rule.startLocal,
    endLocal: rule.endLocal,
    effectiveFrom: rule.effectiveFrom,
    effectiveTo: rule.effectiveTo ?? "",
    slotGranularityMins: rule.slotGranularityMins,
    isActive: rule.isActive,
  };
}

function toExceptionFormValues(exception: AvailabilityException, timezone: string): ExceptionFormValues {
  return {
    practitionerId: exception.practitionerId,
    exceptionType: exception.exceptionType,
    startsAt: toDateTimeLocalValue(exception.startsAt, timezone),
    endsAt: toDateTimeLocalValue(exception.endsAt, timezone),
    reason: exception.reason ?? "",
  };
}

export function AdminSchedulePage() {
  const queryClient = useQueryClient();
  const { csrfToken } = useAuth();
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editingExceptionId, setEditingExceptionId] = useState<string | null>(null);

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

  const practitioners = practitionersQuery.data ?? [];
  const defaultPractitioner = practitioners[0] ?? null;
  const defaultRule = useMemo(
    () => buildDefaultRule(defaultPractitioner?.id ?? "", defaultPractitioner?.timezone ?? "UTC"),
    [defaultPractitioner],
  );
  const defaultException = useMemo(
    () => buildDefaultException(defaultPractitioner?.id ?? "", defaultPractitioner?.timezone ?? "UTC"),
    [defaultPractitioner],
  );

  const createRuleMutation = useMutation({
    mutationFn: (values: RuleFormValues) => adminApi.createAvailabilityRule(buildRulePayload(values), csrfToken),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityRules() });
    },
  });

  const updateRuleMutation = useMutation({
    mutationFn: ({ ruleId, values }: { ruleId: string; values: RuleFormValues }) =>
      adminApi.updateAvailabilityRule(ruleId, buildRulePayload(values), csrfToken),
    onSuccess: async () => {
      setEditingRuleId(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityRules() });
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: (ruleId: string) => adminApi.deleteAvailabilityRule(ruleId, csrfToken),
    onSuccess: async (_, ruleId) => {
      if (editingRuleId === ruleId) {
        setEditingRuleId(null);
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityRules() });
    },
  });

  const createExceptionMutation = useMutation({
    mutationFn: (values: ExceptionFormValues) => {
      const timezone = practitioners.find((item) => item.id === values.practitionerId)?.timezone ?? "UTC";
      return adminApi.createAvailabilityException(buildExceptionPayload(values, timezone), csrfToken);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityExceptions() });
    },
  });

  const updateExceptionMutation = useMutation({
    mutationFn: ({ exceptionId, values }: { exceptionId: string; values: ExceptionFormValues }) => {
      const timezone = practitioners.find((item) => item.id === values.practitionerId)?.timezone ?? "UTC";
      return adminApi.updateAvailabilityException(exceptionId, buildExceptionPayload(values, timezone), csrfToken);
    },
    onSuccess: async () => {
      setEditingExceptionId(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityExceptions() });
    },
  });

  const deleteExceptionMutation = useMutation({
    mutationFn: (exceptionId: string) => adminApi.deleteAvailabilityException(exceptionId, csrfToken),
    onSuccess: async (_, exceptionId) => {
      if (editingExceptionId === exceptionId) {
        setEditingExceptionId(null);
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.availabilityExceptions() });
    },
  });

  const groupedRules = useMemo(
    () => (rulesQuery.data ?? []).slice().sort((left, right) => left.dayOfWeek - right.dayOfWeek || left.startLocal.localeCompare(right.startLocal)),
    [rulesQuery.data],
  );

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

  if (!defaultPractitioner) {
    return <InlineError message="No practitioners are available to configure." />;
  }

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
          <h2 className="card-title">{groupedRules.filter((rule) => rule.isActive).length} active weekly rules</h2>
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
            {groupedRules.length === 0 ? (
              <p className="page-copy page-copy-small">No recurring rules configured yet.</p>
            ) : (
              groupedRules.map((rule) => {
                const isEditing = editingRuleId === rule.id;
                return (
                  <article key={rule.id} className="schedule-row panel panel-muted stack-sm">
                    {isEditing ? (
                      <RuleEditor
                        practitioners={practitioners}
                        initialValues={toRuleFormValues(rule)}
                        submitLabel="Update rule"
                        pendingLabel="Updating rule..."
                        isPending={updateRuleMutation.isPending}
                        onSubmit={async (values) => {
                          await updateRuleMutation.mutateAsync({ ruleId: rule.id, values });
                        }}
                        onCancel={() => setEditingRuleId(null)}
                      />
                    ) : (
                      <>
                        <div>
                          <div className="cluster">
                            <h3 className="card-title">{weekdayNames[rule.dayOfWeek] ?? "Unknown"}</h3>
                            <StatusBadge tone={rule.isActive ? "success" : "muted"}>{rule.isActive ? "active" : "inactive"}</StatusBadge>
                          </div>
                          <p className="page-copy page-copy-small">{rule.startLocal} - {rule.endLocal} in {rule.timezone}</p>
                          <p className="page-copy page-copy-small">Effective from {rule.effectiveFrom}{rule.effectiveTo ? ` until ${rule.effectiveTo}` : ""} with {rule.slotGranularityMins}-minute slots.</p>
                        </div>
                        <div className="cluster">
                          <button type="button" className="button button-secondary" onClick={() => setEditingRuleId(rule.id)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="button button-secondary"
                            onClick={() => void deleteRuleMutation.mutateAsync(rule.id)}
                            disabled={deleteRuleMutation.isPending}
                          >
                            {deleteRuleMutation.isPending && deleteRuleMutation.variables === rule.id ? "Deleting..." : "Delete"}
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                );
              })
            )}
          </div>

          <div className="panel panel-muted stack-md">
            <div>
              <p className="meta-label">Add recurring rule</p>
            </div>
            <RuleEditor
              practitioners={practitioners}
              initialValues={defaultRule}
              submitLabel="Save recurring rule"
              pendingLabel="Saving rule..."
              isPending={createRuleMutation.isPending}
              onSubmit={async (values) => {
                await createRuleMutation.mutateAsync(values);
              }}
            />
          </div>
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
              {exceptions.length === 0 ? (
                <p className="page-copy page-copy-small">No exceptions configured yet.</p>
              ) : (
                exceptions.map((exception) => {
                  const timezone = practitioners.find((item) => item.id === exception.practitionerId)?.timezone ?? "UTC";
                  const isEditing = editingExceptionId === exception.id;
                  return (
                    <article key={exception.id} className="list-card stack-sm">
                      {isEditing ? (
                        <ExceptionEditor
                          practitioners={practitioners}
                          initialValues={toExceptionFormValues(exception, timezone)}
                          submitLabel="Update exception"
                          pendingLabel="Updating exception..."
                          isPending={updateExceptionMutation.isPending}
                          onSubmit={async (values) => {
                            await updateExceptionMutation.mutateAsync({ exceptionId: exception.id, values });
                          }}
                          onCancel={() => setEditingExceptionId(null)}
                        />
                      ) : (
                        <>
                          <div className="list-card__header">
                            <h3 className="card-title">{exception.exceptionType === "unavailable" ? "Blocked time" : "Extra availability"}</h3>
                            <StatusBadge tone={exception.exceptionType === "unavailable" ? "warning" : "accent"}>{exception.exceptionType}</StatusBadge>
                          </div>
                          <p className="page-copy page-copy-small">{formatDateTime(exception.startsAt, timezone)} to {formatDateTime(exception.endsAt, timezone)}</p>
                          {exception.reason ? <p className="page-copy page-copy-small">{exception.reason}</p> : null}
                          <div className="cluster">
                            <button type="button" className="button button-secondary" onClick={() => setEditingExceptionId(exception.id)}>
                              Edit
                            </button>
                            <button
                              type="button"
                              className="button button-secondary"
                              onClick={() => void deleteExceptionMutation.mutateAsync(exception.id)}
                              disabled={deleteExceptionMutation.isPending}
                            >
                              {deleteExceptionMutation.isPending && deleteExceptionMutation.variables === exception.id ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        </>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>

          <section className="panel panel-muted stack-md">
            <div>
              <p className="meta-label">Add exception</p>
            </div>

            <ExceptionEditor
              practitioners={practitioners}
              initialValues={defaultException}
              submitLabel="Save exception"
              pendingLabel="Saving exception..."
              isPending={createExceptionMutation.isPending}
              onSubmit={async (values) => {
                await createExceptionMutation.mutateAsync(values);
              }}
            />
          </section>
        </div>
      </section>
    </div>
  );
}
