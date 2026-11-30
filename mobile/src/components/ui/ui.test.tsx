import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Palette } from "@/constants/palette";

import { AddButton } from "./add-button";
import { Button } from "./button";
import { Chip } from "./chip";
import { ConfirmPanel } from "./confirm-panel";
import { ErrorNote } from "./error-note";
import { Fact, FactList } from "./fact-list";
import { FormSection } from "./form-section";
import { LinkGroup, LinkRow } from "./link-row";
import { LoadFailed } from "./load-failed";
import { LoadingNote } from "./loading-note";
import { OptionPicker } from "./option-picker";
import { PageHeader } from "./page-header";
import { Screen } from "./screen";
import { SectionHeader } from "./section-header";
import { Sheet } from "./sheet";
import { SuccessDialog } from "./success-dialog";
import { SuccessNote } from "./success-note";
import { TextField } from "./text-field";
import { Toggle } from "./toggle";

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

describe("TextField: the Return key", () => {
  it("says Done on a single-line field, which closes the keyboard", async () => {
    await render(<TextField label="Name" value="" onChangeText={jest.fn()} />);

    expect(screen.getByLabelText("Name").props.returnKeyType).toBe("done");
  });

  it("says Next and moves on when the form gives a next field", async () => {
    const onNext = jest.fn();
    await render(<TextField label="Name" value="" onChangeText={jest.fn()} onNext={onNext} />);

    const input = screen.getByLabelText("Name");
    expect(input.props.returnKeyType).toBe("next");
    await fireEvent(input, "submitEditing");
    expect(onNext).toHaveBeenCalled();
  });

  it("is left alone on a multiline field, where Return makes a new line", async () => {
    const onNext = jest.fn();
    await render(
      <TextField label="Notes" multiline value="" onChangeText={jest.fn()} onNext={onNext} />,
    );

    const input = screen.getByLabelText("Notes");
    expect(input.props.returnKeyType).toBeUndefined();
    expect(input.props.onSubmitEditing).toBeUndefined();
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

describe("Toggle", () => {
  it("is a switch that says whether it is on, and flips when pressed", async () => {
    const onChange = jest.fn();
    const { rerender } = await render(
      <Toggle label="Public organization" value={false} onChange={onChange} />,
    );

    const toggle = screen.getByRole("switch", { name: "Public organization" });
    expect(toggle).not.toBeChecked();
    await fireEvent.press(toggle);
    expect(onChange).toHaveBeenCalledWith(true);

    await rerender(<Toggle label="Public organization" value onChange={onChange} />);
    expect(screen.getByRole("switch", { name: "Public organization" })).toBeChecked();
  });

  it("shows what turning it on does", async () => {
    await render(
      <Toggle label="Reminders" description="Get a nudge to water." value onChange={jest.fn()} />,
    );

    expect(screen.getByText("Get a nudge to water.")).toBeTruthy();
  });

  it("ignores presses when disabled", async () => {
    const onChange = jest.fn();
    await render(<Toggle label="Reminders" value={false} onChange={onChange} disabled />);

    await fireEvent.press(screen.getByRole("switch", { name: "Reminders" }));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("SuccessDialog", () => {
  it("confirms the result and offers one way forward", async () => {
    const onAction = jest.fn();
    await render(
      <SuccessDialog
        visible
        title="Organization created"
        outcome="You're the owner of this organization."
        detail="Invite people whenever you're ready."
        actionLabel="Continue"
        onAction={onAction}
      />,
    );

    expect(screen.getByRole("header", { name: "Organization created" })).toBeTruthy();
    expect(screen.getByText("You're the owner of this organization.")).toBeTruthy();
    expect(screen.getByText("Invite people whenever you're ready.")).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("shows nothing until it is visible", async () => {
    await render(
      <SuccessDialog
        visible={false}
        title="Organization created"
        outcome="You're the owner of this organization."
        actionLabel="Continue"
        onAction={jest.fn()}
      />,
    );

    expect(screen.queryByText("Organization created")).toBeNull();
  });
});

describe("FormSection", () => {
  it("heads a group of fields with its title and purpose", async () => {
    await render(
      <FormSection title="Members" description="Invited members count toward the limit.">
        <TextField label="Member limit" value="" onChangeText={jest.fn()} />
      </FormSection>,
    );

    expect(screen.getByRole("header", { name: "Members" })).toBeTruthy();
    expect(screen.getByText("Invited members count toward the limit.")).toBeTruthy();
    expect(screen.getByLabelText("Member limit")).toBeTruthy();
  });
});

describe("PageHeader", () => {
  it("titles the page and offers its add action, named for what it creates", async () => {
    const onPress = jest.fn();
    await render(
      <PageHeader
        title="Gardens"
        action={{ label: "New", accessibilityLabel: "Create garden", onPress }}
      />,
    );

    expect(screen.getByRole("header", { name: "Gardens" })).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("can offer a second action with its own icon and word", async () => {
    const onPress = jest.fn();
    await render(
      <PageHeader
        title="Gardens"
        secondaryAction={{
          icon: "qr-code-outline",
          label: "Scan",
          accessibilityLabel: "Scan a code",
          onPress,
        }}
      />,
    );

    expect(screen.getByText("Scan")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Scan a code" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("can have no action", async () => {
    await render(<PageHeader title="Gardens" />);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("starts below the status bar and any notch", async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        <PageHeader title="Gardens" />
      </SafeAreaProvider>,
    );

    const header = screen.getByRole("header", { name: "Gardens" }).parent;
    expect(StyleSheet.flatten(header?.props.style).paddingTop).toBeGreaterThanOrEqual(47);
  });
});

describe("Screen", () => {
  it("shows a header above its content when given one", async () => {
    await render(
      <Screen header={<PageHeader title="Gardens" />}>
        <Text>Back yard</Text>
      </Screen>,
    );

    expect(screen.getByRole("header", { name: "Gardens" })).toBeTruthy();
    expect(screen.getByText("Back yard")).toBeTruthy();
  });
});

describe("AddButton", () => {
  it("shows a short word but tells a screen reader what it creates", async () => {
    const onPress = jest.fn();
    await render(<AddButton label="New" accessibilityLabel="Create garden" onPress={onPress} />);

    expect(screen.getByText("New")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("LinkRow", () => {
  it("opens its page, and says its value along with its label", async () => {
    const onPress = jest.fn();
    await render(
      <LinkGroup>
        <LinkRow label="Members" value="12" onPress={onPress} />
        <LinkRow label="Invites" onPress={jest.fn()} />
      </LinkGroup>,
    );

    expect(screen.getByText("12")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Members, 12" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Invites" })).toBeTruthy();
  });
});

describe("TextField: character limit", () => {
  it("counts a multiline field's characters against the limit and stops typing at it", async () => {
    await render(
      <TextField label="Notes" multiline maxLength={500} value="Sunny" onChangeText={jest.fn()} />,
    );

    expect(screen.getByText("5/500")).toBeTruthy();
    expect(screen.getByLabelText("Notes").props.maxLength).toBe(500);
  });

  it("stops a single-line field at its limit without showing a count", async () => {
    await render(
      <TextField label="Name" maxLength={75} value="Garden Club" onChangeText={jest.fn()} />,
    );

    expect(screen.queryByText("11/75")).toBeNull();
    expect(screen.getByLabelText("Name").props.maxLength).toBe(75);
  });

  it("marks a value that's already over the limit, without cutting it short", async () => {
    await render(
      <TextField
        label="Notes"
        multiline
        maxLength={75}
        value={"a".repeat(90)}
        onChangeText={jest.fn()}
      />,
    );

    expect(StyleSheet.flatten(screen.getByText("90/75").props.style).color).toBe(Palette.errorText);
    expect(screen.getByLabelText("Notes").props.maxLength).toBeUndefined();
  });

  it("has no count without a limit", async () => {
    await render(<TextField label="Name" value="Garden Club" onChangeText={jest.fn()} />);

    expect(screen.queryByText(/\/\d+$/)).toBeNull();
  });
});

describe("Chip", () => {
  it("is a button by default, named for what it does", async () => {
    const onPress = jest.fn();
    await render(<Chip label="Tomato" accessibilityLabel="Use Tomato" onPress={onPress} />);

    await fireEvent.press(screen.getByRole("button", { name: "Use Tomato" }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("says whether it's chosen when it's one of a set", async () => {
    await render(<Chip role="radio" label="seeds" selected onPress={jest.fn()} />);

    expect(screen.getByRole("radio", { name: "seeds" })).toBeChecked();
  });
});

describe("Sheet", () => {
  it("shows its content only while visible", async () => {
    const { rerender } = await render(
      <Sheet visible={false} onClose={jest.fn()}>
        <Text>Choose a unit</Text>
      </Sheet>,
    );
    expect(screen.queryByText("Choose a unit")).toBeNull();

    await rerender(
      <Sheet visible onClose={jest.fn()}>
        <Text>Choose a unit</Text>
      </Sheet>,
    );
    expect(screen.getByText("Choose a unit")).toBeTruthy();
  });
});

describe("FactList", () => {
  it("shows each label with its value", async () => {
    await render(
      <FactList>
        <Fact label="Planted" value="Mar 15, 2025" />
      </FactList>,
    );

    expect(screen.getByText("Planted")).toBeTruthy();
    expect(screen.getByText("Mar 15, 2025")).toBeTruthy();
  });
});

describe("SectionHeader", () => {
  it("titles a section and offers its add action", async () => {
    const onPress = jest.fn();
    await render(
      <SectionHeader
        title="Plantings"
        action={{ label: "Add", accessibilityLabel: "Add planting", onPress }}
      />,
    );

    expect(screen.getByRole("header", { name: "Plantings" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add planting" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
