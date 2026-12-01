import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type {
  HarvestImportMode,
  HarvestImportResult,
  HarvestReportFormat,
} from "../../../../shared/harvest-reports";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import type { StatisticsOption } from "@/features/statistics/api";
import { StatisticsPicker } from "@/features/statistics/choice-picker";
import { useAction } from "@/hooks/use-action";
import { useResource } from "@/hooks/use-resource";
import { fromDateText, toDateText } from "@/lib/date-text";

import {
  downloadHarvestReport,
  getHarvestReportAccess,
  importHarvestReport,
  type PickedReport,
  type ReportPeriod,
} from "./api";
import { pickHarvestReport, saveHarvestReport } from "./files";

const formats = [
  { value: "csv", label: "CSV" },
  { value: "xlsx", label: "XLSX" },
] satisfies { value: HarvestReportFormat; label: string }[];

function reportPeriod(): ReportPeriod {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { from: toDateText(start), to: toDateText(end) };
}

export function HarvestReportsScreen({
  gardenId,
  gardenName,
}: {
  gardenId?: string;
  gardenName?: string;
}) {
  const [gardens, setGardens] = useState<StatisticsOption[]>([]);
  const selectedId = gardenId ?? gardens[0]?.id;
  return (
    <Screen>
      {gardenId ? (
        gardenName ? (
          <SectionHeader title={gardenName} />
        ) : null
      ) : (
        <Card>
          <StatisticsPicker label="Garden" kind="gardens" value={gardens} onChange={setGardens} />
        </Card>
      )}
      <GardenReports key={selectedId ?? "no-garden"} gardenId={selectedId} />
    </Screen>
  );
}

function GardenReports({ gardenId }: { gardenId?: string }) {
  const getAccess = useCallback(
    async () => (gardenId ? getHarvestReportAccess(gardenId) : null),
    [gardenId],
  );
  const access = useResource(getAccess);
  return (
    <>
      {gardenId && access.loading ? <LoadingNote label="Loading harvest reports…" /> : null}
      {access.error ? <LoadFailed message={access.error.message} onRetry={access.reload} /> : null}
      {gardenId && access.data ? <ExportSection gardenId={gardenId} /> : null}
      <ImportSection
        gardenId={access.data?.canReplace ? gardenId : undefined}
        gardenName={access.data?.gardenName}
      />
    </>
  );
}

function ExportSection({ gardenId }: { gardenId: string }) {
  const [period, setPeriod] = useState(reportPeriod);
  const [format, setFormat] = useState<HarvestReportFormat>("csv");
  const [errors, setErrors] = useState<Partial<ReportPeriod>>({});
  const action = useAction();

  function setDate(field: keyof ReportPeriod, value: string) {
    setPeriod((current) => ({ ...current, [field]: value }));
    setErrors({});
    action.clearError();
  }

  function download() {
    const nextErrors: Partial<ReportPeriod> = {};
    const { from, to } = { from: period.from.trim(), to: period.to.trim() };
    if (!fromDateText(from)) nextErrors.from = "Enter a valid start date.";
    if (!fromDateText(to)) nextErrors.to = "Enter a valid end date.";
    if (!nextErrors.from && !nextErrors.to && from > to) {
      nextErrors.to = "End date cannot be before the start date.";
    }
    setErrors(nextErrors);
    if (nextErrors.from || nextErrors.to) return;
    void action.run(async () => {
      const file = await downloadHarvestReport(gardenId, format, { from, to });
      await saveHarvestReport(file, `harvests-${from}-${to}.${format}`);
    });
  }

  return (
    <View style={styles.section}>
      <SectionHeader title="Export planting report" />
      <Card>
        <DateField
          label="Planting start date"
          value={period.from}
          error={errors.from}
          onChangeText={(value) => setDate("from", value)}
        />
        <DateField
          label="Planting end date"
          value={period.to}
          error={errors.to}
          onChangeText={(value) => setDate("to", value)}
        />
        <SegmentedControl
          label="Spreadsheet format"
          options={formats}
          value={format}
          onChange={setFormat}
        />
        {action.error ? <ErrorNote message={action.error} /> : null}
        <Button
          label={action.busy ? "Preparing spreadsheet…" : "Export spreadsheet"}
          loading={action.busy}
          onPress={download}
        />
      </Card>
    </View>
  );
}

type Preview = { file: PickedReport; result: HarvestImportResult };

function ImportSection({ gardenId, gardenName }: { gardenId?: string; gardenName?: string }) {
  const [mode, setMode] = useState<HarvestImportMode>("new");
  const [preview, setPreview] = useState<Preview>();
  const [outcome, setOutcome] = useState<HarvestImportResult>();
  const [confirming, setConfirming] = useState(false);
  const [phase, setPhase] = useState<"pick" | "validate" | "save">("pick");
  const [shownErrors, setShownErrors] = useState(20);
  const action = useAction();
  const target =
    mode === "replace" && gardenId
      ? { mode: "replace" as const, gardenId }
      : { mode: "new" as const };
  const replacing = target.mode === "replace";

  function chooseMode(next: HarvestImportMode) {
    if (next === mode) return;
    action.clearError();
    setPreview(undefined);
    setOutcome(undefined);
    setMode(next);
  }

  function chooseFile() {
    void action.run(async () => {
      setPhase("pick");
      const file = await pickHarvestReport();
      if (!file) return;
      setPhase("validate");
      setOutcome(undefined);
      setPreview(undefined);
      setShownErrors(20);
      const result = await importHarvestReport(target, file, "preview");
      setPreview({ file, result });
    });
  }

  function save() {
    if (!preview || preview.result.errors.length) return;
    const commitTarget =
      target.mode === "replace"
        ? { ...target, confirmation: preview.result.confirmation ?? undefined }
        : target;
    if (commitTarget.mode === "replace" && !commitTarget.confirmation) return;
    void action.run(async () => {
      setPhase("save");
      const result = await importHarvestReport(commitTarget, preview.file, "commit");
      if (result.errors.length) {
        setShownErrors(20);
        setPreview({ file: preview.file, result });
      } else {
        setOutcome(result);
        setPreview(undefined);
      }
      setConfirming(false);
    });
  }

  const readyToSave =
    preview && !preview.result.errors.length && (!replacing || preview.result.confirmation);
  const result = preview?.result;

  return (
    <View style={styles.section}>
      <SectionHeader title="Import garden spreadsheet" />
      <Card>
        <Text style={styles.help}>
          {gardenId
            ? "Create a personal garden or replace the beds, plantings, and harvests in the selected garden."
            : "Use an exported CSV or XLSX report to create a personal garden."}
        </Text>
        {gardenId ? (
          <View style={styles.section}>
            <Button
              label="New personal garden"
              variant={replacing ? "secondary" : "primary"}
              disabled={action.busy}
              onPress={() => chooseMode("new")}
            />
            <Button
              label={`Replace ${gardenName ?? "selected garden"}`}
              variant={replacing ? "primary" : "secondary"}
              disabled={action.busy}
              onPress={() => chooseMode("replace")}
            />
          </View>
        ) : null}
        <Button
          label={
            action.busy && phase === "validate" ? "Checking spreadsheet…" : "Choose spreadsheet"
          }
          variant="secondary"
          loading={action.busy && phase !== "save"}
          disabled={action.busy}
          onPress={chooseFile}
        />
        {action.error && !confirming ? <ErrorNote message={action.error} /> : null}
        {preview ? <Text style={styles.fileName}>{preview.file.name}</Text> : null}
        {outcome ? (
          <SuccessNote
            message={
              replacing
                ? `Replaced the contents of ${outcome.gardenName}.`
                : `Created ${outcome.gardenName}.`
            }
          />
        ) : null}
        {result && !result.errors.length ? (
          <>
            <Text style={styles.fileName}>{result.gardenName}</Text>
            <View style={styles.summary}>
              <Text style={styles.summaryLabel}>In the spreadsheet</Text>
              <Text style={styles.help}>
                {`${result.incoming.beds} beds, ${result.incoming.plantings} plantings, ${result.incoming.harvests} harvests`}
              </Text>
            </View>
            {replacing ? (
              <View style={styles.summary}>
                <Text style={styles.summaryLabel}>To be removed</Text>
                <Text style={styles.help}>
                  {`${result.removed.beds} beds, ${result.removed.plantings} plantings, ${result.removed.harvests} harvests, ${result.removed.observations} observations, ${result.removed.photos} photos`}
                </Text>
              </View>
            ) : null}
          </>
        ) : null}
        {result?.errors.length ? (
          <>
            <ErrorNote message="Correct the errors and choose the updated spreadsheet." />
            {result.errors.slice(0, shownErrors).map((issue, index) => (
              <View key={index} style={styles.summary}>
                <Text style={styles.summaryLabel}>
                  {issue.field === "Row" ? `Row ${issue.row}` : `Row ${issue.row}, ${issue.field}`}
                </Text>
                <Text style={styles.help}>{issue.message}</Text>
              </View>
            ))}
            {result.errors.length > shownErrors ? (
              <Button
                label="Show more validation errors"
                variant="secondary"
                onPress={() => setShownErrors(shownErrors + 20)}
              />
            ) : null}
          </>
        ) : null}
        {readyToSave ? (
          <Button
            label={replacing ? "Replace Existing Garden" : "Create Garden"}
            variant={replacing ? "destructive" : "primary"}
            loading={action.busy && phase === "save"}
            disabled={action.busy}
            onPress={replacing ? () => setConfirming(true) : save}
          />
        ) : null}
      </Card>
      <Sheet
        visible={confirming}
        onClose={() => {
          if (!action.busy) setConfirming(false);
        }}
      >
        {action.error ? <ErrorNote message={action.error} /> : null}
        <ConfirmPanel
          question={`Replace the contents of ${gardenName ?? "this garden"}? Beds, plantings, and harvests omitted from the spreadsheet will be permanently removed, including observations and photos attached to removed plantings.`}
          confirmLabel="Replace garden"
          confirmAccessibilityLabel="Confirm replacement"
          cancelAccessibilityLabel="Cancel replacement"
          busy={action.busy}
          onConfirm={save}
          onCancel={() => setConfirming(false)}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  help: { color: Palette.secondaryText, lineHeight: 20 },
  fileName: { color: Palette.forest, fontWeight: "600" },
  // A short label, then what it labels on the line below.
  summary: { gap: 2 },
  summaryLabel: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
});
