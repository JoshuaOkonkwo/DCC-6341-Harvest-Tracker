import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { Button } from "./button";
import { ConfirmPanel } from "./confirm-panel";
import { ErrorNote } from "./error-note";
import { LoadFailed } from "./load-failed";
import { LoadingNote } from "./loading-note";
import { OptionPicker } from "./option-picker";
import { SuccessNote } from "./success-note";
import { TextField } from "./text-field";

describe("Button", () => {
  it("calls onPress when pressed", async () => {
    const onPress = jest.fn();
    await render(<Button label="Create invite" onPress={onPress} />);

    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("ignores presses while it is loading or disabled", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<Button label="Save" onPress={onPress} loading />);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await rerender(<Button label="Save" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(onPress).not.toHaveBeenCalled();
  });

  it("can be named for what it acts on, so a list of them is distinguishable", async () => {
    await render(
      <Button label="Remove" accessibilityLabel="Remove Sam Chen" onPress={jest.fn()} />,
    );

    expect(screen.getByRole("button", { name: "Remove Sam Chen" })).toBeTruthy();
  });

  it("tells assistive technology when it is busy", async () => {
    await render(<Button label="Save" onPress={jest.fn()} loading />);

    expect(screen.getByRole("button", { name: "Save" })).toBeBusy();
  });
});

describe("TextField", () => {
  it("shows its label, marks optional fields, and passes typing on", async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="Uses allowed" optional value="" onChangeText={onChangeText} />);

    expect(screen.getByText("Uses allowed")).toBeTruthy();
    expect(screen.getByText("Optional")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Uses allowed"), "5");
    expect(onChangeText).toHaveBeenCalledWith("5");
  });

  it("says what is wrong, in words, when it has an error", async () => {
    await render(
      <TextField
        label="Uses allowed"
        value="x"
        onChangeText={jest.fn()}
        error="Use a whole number of 1 or more."
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/Use a whole number of 1 or more\.$/);
  });
});

describe("TextField: multiline", () => {
  it("can take several lines, with room for them", async () => {
    await render(<TextField label="Description" multiline value="" onChangeText={jest.fn()} />);

    const input = screen.getByLabelText("Description");
    expect(input.props.multiline).toBe(true);
    expect(StyleSheet.flatten(input.props.style).minHeight).toBeGreaterThanOrEqual(64);
  });
});

describe("TextField: account", () => {
  it("is taller than a garden data field, as the UI spec asks of account fields", async () => {
    await render(
      <TextField label="Email address" size="account" value="" onChangeText={jest.fn()} />,
    );

    const input = screen.getByLabelText("Email address");
    expect(StyleSheet.flatten(input.props.style).minHeight).toBe(56);
  });
});

describe("TextField: password", () => {
  it("hides what was typed until the person asks to see it, then hides it again", async () => {
    await render(
      <TextField label="Password" secureTextEntry value="Secret1" onChangeText={jest.fn()} />,
    );

    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
  });

  it("has no show button when it isn't a password field", async () => {
    await render(<TextField label="Email address" value="" onChangeText={jest.fn()} />);

    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("ErrorNote", () => {
  it("announces its message", async () => {
    await render(<ErrorNote message="You can't manage this organization." />);

    expect(screen.getByRole("alert")).toHaveTextContent(/You can't manage this organization\.$/);
  });
});

describe("OptionPicker", () => {
  const options = [
    { value: "member", label: "Member" },
    { value: "manager", label: "Manager" },
  ];

  it("shows the options as a radio group with the current one selected", async () => {
    await render(
      <OptionPicker label="Role" options={options} value="member" onChange={jest.fn()} />,
    );

    expect(screen.getByRole("radio", { name: "Member" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Manager" })).not.toBeChecked();
  });

  it("reports the option that is chosen", async () => {
    const onChange = jest.fn();
    await render(
      <OptionPicker label="Role" options={options} value="member" onChange={onChange} />,
    );

    await fireEvent.press(screen.getByRole("radio", { name: "Manager" }));

    expect(onChange).toHaveBeenCalledWith("manager");
  });
});

describe("LoadingNote", () => {
  it("shows and announces what is loading", async () => {
    await render(<LoadingNote label="Loading members…" />);

    expect(screen.getByText("Loading members…")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Loading members…" })).toBeTruthy();
  });
});

describe("LoadFailed", () => {
  it("says what went wrong and offers to try again", async () => {
    const onRetry = jest.fn();
    await render(<LoadFailed message="Can't reach the server." onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent(/Can't reach the server\.$/);
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("ConfirmPanel", () => {
  it("asks the question and reports which answer was chosen", async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    await render(
      <ConfirmPanel
        question="Remove Sam Chen? They lose access."
        confirmLabel="Yes, remove"
        confirmAccessibilityLabel="Yes, remove Sam Chen"
        cancelAccessibilityLabel="Cancel removing Sam Chen"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText("Remove Sam Chen? They lose access.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel removing Sam Chen" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove Sam Chen" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("can't be cancelled or confirmed again while the answer is being carried out", async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    await render(
      <ConfirmPanel
        question="Remove Sam Chen?"
        confirmLabel="Yes, remove"
        confirmAccessibilityLabel="Yes, remove Sam Chen"
        cancelAccessibilityLabel="Cancel removing Sam Chen"
        busy
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Cancel removing Sam Chen" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove Sam Chen" }));

    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("OptionPicker: tap targets", () => {
  it("makes each option at least 44 px tall, as the UI spec asks of controls", async () => {
    await render(
      <OptionPicker
        label="Role"
        options={[{ value: "member", label: "Member" }]}
        value="member"
        onChange={jest.fn()}
      />,
    );

    const style = StyleSheet.flatten(screen.getByRole("radio", { name: "Member" }).props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });
});

describe("SuccessNote", () => {
  it("announces what worked, politely", async () => {
    await render(<SuccessNote message="Changes saved." />);

    expect(screen.getByRole("alert")).toHaveTextContent(/Changes saved\.$/);
    expect(screen.getByRole("alert").props.accessibilityLiveRegion).toBe("polite");
  });
});
