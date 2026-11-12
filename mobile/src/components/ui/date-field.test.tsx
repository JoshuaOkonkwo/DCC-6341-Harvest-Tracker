import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import { fromDateAndTimeText, fromDateText, toDateText, toTimeText } from "@/lib/date-text";

import { DateField } from "./date-field";

jest.mock("@react-native-community/datetimepicker", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => createElement(View, props),
    DateTimePickerAndroid: { open: jest.fn() },
  };
});

const open = jest.mocked(DateTimePickerAndroid.open);

function onPlatform(os: typeof Platform.OS) {
  jest.replaceProperty(Platform, "OS", os);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe("toDateText and fromDateText", () => {
  it("writes the local day, even late in the evening", () => {
    expect(toDateText(new Date(2026, 2, 15, 23, 59))).toBe("2026-03-15");
    expect(toDateText(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
  });

  it("reads a day back as local midnight", () => {
    expect(fromDateText("2026-03-15")).toEqual(new Date(2026, 2, 15));
    expect(fromDateText(" 2026-03-15 ")).toEqual(new Date(2026, 2, 15));
  });

  it("refuses text that isn't a real day", () => {
    expect(fromDateText("2026-02-30")).toBeUndefined();
    expect(fromDateText("2026-13-01")).toBeUndefined();
    expect(fromDateText("3/15/2026")).toBeUndefined();
    expect(fromDateText("")).toBeUndefined();
  });
});

describe("DateField", () => {
  it("can be typed into", async () => {
    const onChangeText = jest.fn();
    await render(<DateField label="Date planted" value="" onChangeText={onChangeText} />);

    await fireEvent.changeText(screen.getByLabelText("Date planted"), "2026-03-15");

    expect(onChangeText).toHaveBeenCalledWith("2026-03-15");
  });

  it("shows its error", async () => {
    await render(
      <DateField label="Date planted" value="x" onChangeText={jest.fn()} error="Enter a date." />,
    );

    expect(screen.getByText("Enter a date.")).toBeTruthy();
  });

  it("picks a day on iOS in a sheet, written on Done", async () => {
    onPlatform("ios");
    const onChangeText = jest.fn();
    await render(<DateField label="Date planted" value="2026-03-15" onChangeText={onChangeText} />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose date planted from a calendar" }),
    );
    const picker = screen.getByTestId("date-field-picker");
    expect(picker.props.value).toEqual(new Date(2026, 2, 15));
    expect(picker.props.themeVariant).toBe("light");
    await fireEvent(picker, "valueChange", {}, new Date(2026, 3, 2, 22, 30));
    expect(onChangeText).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));

    expect(onChangeText).toHaveBeenCalledWith("2026-04-02");
    expect(screen.queryByTestId("date-field-picker")).toBeNull();
  });

  it("changes nothing when the iOS sheet is cancelled", async () => {
    onPlatform("ios");
    const onChangeText = jest.fn();
    await render(<DateField label="Date planted" value="" onChangeText={onChangeText} />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose date planted from a calendar" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(onChangeText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("date-field-picker")).toBeNull();
  });

  it("opens the Android dialog at the typed day and writes the picked local day", async () => {
    onPlatform("android");
    const onChangeText = jest.fn();
    await render(<DateField label="Date planted" value="2026-03-15" onChangeText={onChangeText} />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose date planted from a calendar" }),
    );

    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "date", value: new Date(2026, 2, 15) }),
    );
    const { onValueChange } = open.mock.calls[0][0];
    onValueChange?.({} as never, new Date(2026, 4, 9, 23, 45));
    expect(onChangeText).toHaveBeenCalledWith("2026-05-09");
  });

  it("starts the picker at today when the typed text isn't a date", async () => {
    onPlatform("android");
    await render(<DateField label="Date planted" value="soon" onChangeText={jest.fn()} />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose date planted from a calendar" }),
    );

    expect(toDateText(open.mock.calls[0][0].value)).toBe(toDateText(new Date()));
  });

  it("is typed only on the web, where there's no picker", async () => {
    onPlatform("web");
    await render(<DateField label="Date planted" value="" onChangeText={jest.fn()} />);

    expect(screen.queryByRole("button", { name: /calendar/ })).toBeNull();
  });
});

describe("toTimeText and fromDateAndTimeText", () => {
  it("writes the local time on a 24-hour clock", () => {
    expect(toTimeText(new Date(2026, 2, 15, 9, 5))).toBe("09:05");
    expect(toTimeText(new Date(2026, 2, 15, 23, 59))).toBe("23:59");
  });

  it("reads a day and a time back as that local moment", () => {
    expect(fromDateAndTimeText("2026-03-15", "09:05")).toEqual(new Date(2026, 2, 15, 9, 5));
    expect(fromDateAndTimeText("2026-03-15", " 9:05 ")).toEqual(new Date(2026, 2, 15, 9, 5));
  });

  it("refuses a time or day that isn't one", () => {
    expect(fromDateAndTimeText("2026-03-15", "24:00")).toBeUndefined();
    expect(fromDateAndTimeText("2026-03-15", "12:60")).toBeUndefined();
    expect(fromDateAndTimeText("2026-03-15", "noon")).toBeUndefined();
    expect(fromDateAndTimeText("2026-02-30", "12:00")).toBeUndefined();
  });
});

describe("DateField for a time", () => {
  it("asks for HH:MM and offers a clock", async () => {
    await render(<DateField label="Time" mode="time" value="" onChangeText={jest.fn()} />);

    expect(screen.getByLabelText("Time").props.placeholder).toBe("HH:MM");
    expect(screen.getByRole("button", { name: "Choose time from a clock" })).toBeTruthy();
  });

  it("opens the Android dialog at the typed time and writes the picked time", async () => {
    onPlatform("android");
    const onChangeText = jest.fn();
    await render(<DateField label="Time" mode="time" value="09:30" onChangeText={onChangeText} />);

    await fireEvent.press(screen.getByRole("button", { name: "Choose time from a clock" }));

    expect(open).toHaveBeenCalledWith(expect.objectContaining({ mode: "time" }));
    expect(toTimeText(open.mock.calls[0][0].value)).toBe("09:30");
    open.mock.calls[0][0].onValueChange?.({} as never, new Date(2026, 4, 9, 14, 5));
    expect(onChangeText).toHaveBeenCalledWith("14:05");
  });

  it("picks a time on iOS in a sheet, written on Done", async () => {
    onPlatform("ios");
    const onChangeText = jest.fn();
    await render(<DateField label="Time" mode="time" value="09:30" onChangeText={onChangeText} />);

    await fireEvent.press(screen.getByRole("button", { name: "Choose time from a clock" }));
    const picker = screen.getByTestId("date-field-picker");
    expect(picker.props.mode).toBe("time");
    await fireEvent(picker, "valueChange", {}, new Date(2026, 3, 2, 18, 45));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));

    expect(onChangeText).toHaveBeenCalledWith("18:45");
  });
});
