import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { Chip } from "@/components/ui/chip";
import { LoadFailed } from "@/components/ui/load-failed";
import { Palette } from "@/constants/palette";
import { errorMessage } from "@/lib/api";
import { listStatisticsChoices, type StatisticsOption } from "./api";

type Props = {
  label: string;
  kind?: "gardens" | "crops" | "plantings";
  gardenId?: string;
  crop?: string;
  options?: StatisticsOption[];
  value: StatisticsOption[];
  multiple?: boolean;
  allowAll?: boolean;
  onChange: (values: StatisticsOption[]) => void;
};
export function StatisticsPicker(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Button
        label={`${props.label}: ${props.value.map((v) => v.label).join("; ") || (props.allowAll ? "All" : "Choose")}`}
        variant="secondary"
        onPress={() => setVisible(true)}
      />
      {visible ? <PickerSheet {...props} close={() => setVisible(false)} /> : null}
    </>
  );
}
function PickerSheet({
  label,
  kind,
  gardenId,
  crop,
  options,
  value,
  multiple,
  allowAll,
  onChange,
  close,
}: Props & { close: () => void }) {
  const [draft, setDraft] = useState(value);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<StatisticsOption[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<string | undefined>();
  const load = useCallback(
    (signal: AbortSignal) =>
      kind
        ? listStatisticsChoices(kind, { gardenId, crop, q, cursor: page }, signal)
        : Promise.resolve({
            items: (options ?? []).filter((o) => o.label.toLowerCase().includes(q.toLowerCase())),
            nextCursor: null,
          }),
    [kind, gardenId, crop, q, page, options],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems((current) => (page ? [...current, ...result.items] : result.items));
          setCursor(result.nextCursor);
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, page, revision]);
  function choose(option: StatisticsOption) {
    if (!multiple) {
      onChange([option]);
      close();
      return;
    }
    setDraft((current) =>
      current.some((o) => o.id === option.id)
        ? current.filter((o) => o.id !== option.id)
        : current.length < 3
          ? [...current, option]
          : current,
    );
  }
  return (
    <Sheet visible onClose={close}>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, color: Palette.forest, fontWeight: "700" }}
      >
        {label}
      </Text>
      <TextField
        label={`Search ${label.toLowerCase()}`}
        value={q}
        onChangeText={(text) => {
          setLoading(true);
          setError(null);
          setQ(text);
          setPage(undefined);
          setItems([]);
        }}
      />
      {multiple ? <Text>Choose up to three. {draft.length} selected.</Text> : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
        {allowAll ? (
          <Button
            label="All"
            variant="secondary"
            onPress={() => {
              onChange([]);
              close();
            }}
          />
        ) : null}
        {draft
          .filter((o) => !items.some((item) => item.id === o.id))
          .map((o) => (
            <Chip key={o.id} label={o.label} selected onPress={() => choose(o)} />
          ))}
        {items.map((o) => (
          <Chip
            key={o.id}
            label={o.label}
            selected={draft.some((v) => v.id === o.id)}
            onPress={() => choose(o)}
          />
        ))}
        {!loading && !items.length && !error ? <Text>No matching choices.</Text> : null}
        {error ? (
          <LoadFailed
            message={error}
            onRetry={() => {
              setLoading(true);
              setError(null);
              setRevision((v) => v + 1);
            }}
          />
        ) : null}
        {loading ? (
          <Text accessibilityRole="status">Loading choices...</Text>
        ) : cursor ? (
          <Button
            label="Load more"
            variant="secondary"
            onPress={() => {
              setLoading(true);
              setError(null);
              setPage(cursor);
            }}
          />
        ) : null}
      </ScrollView>
      <View style={{ gap: 8 }}>
        {multiple ? (
          <Button
            label="Apply selection"
            disabled={!draft.length}
            onPress={() => {
              onChange(draft);
              close();
            }}
          />
        ) : null}
        <Button label="Close" variant="secondary" onPress={close} />
      </View>
    </Sheet>
  );
}
