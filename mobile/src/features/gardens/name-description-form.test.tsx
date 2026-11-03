import { fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import { NameDescriptionForm } from "./name-description-form";

const onSubmit = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  onSubmit.mockResolvedValue(undefined);
});

async function fill(name: string, description = "") {
  await fireEvent.changeText(screen.getByLabelText("Name"), name);
  await fireEvent.changeText(screen.getByLabelText("Description"), description);
}

describe("NameDescriptionForm", () => {
  it("shows a name field and an optional description field, starting from what it is given", async () => {
    await render(
      <NameDescriptionForm
        noun="bed"
        initialName="Bed A"
        initialDescription="Sunny"
        submitLabel="Save"
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByLabelText("Name").props.value).toBe("Bed A");
    expect(screen.getByLabelText("Description").props.value).toBe("Sunny");
    expect(screen.getByText("Optional")).toBeTruthy();
  });

  it("submits the trimmed name and description", async () => {
    await render(
      <NameDescriptionForm noun="garden" submitLabel="Create garden" onSubmit={onSubmit} />,
    );

    await fill("  Back yard ", " By the shed ");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "Back yard", description: "By the shed" });
  });

  it("submits no description when it is left empty", async () => {
    await render(
      <NameDescriptionForm noun="garden" submitLabel="Create garden" onSubmit={onSubmit} />,
    );

    await fill("Back yard");
    await fireEvent.press(screen.getByRole("button", { name: "Create garden" }));

    expect(onSubmit).toHaveBeenCalledWith({ name: "Back yard", description: undefined });
  });

  it("explains what is wrong without submitting, and keeps what was typed", async () => {
    await render(<NameDescriptionForm noun="bed" submitLabel="Add bed" onSubmit={onSubmit} />);

    await fill("", "Sunny");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(screen.getByText("Enter a name for the bed.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Description").props.value).toBe("Sunny");
  });

  it("shows a problem with each field next to that field", async () => {
    await render(<NameDescriptionForm noun="bed" submitLabel="Add bed" onSubmit={onSubmit} />);

    await fill("x".repeat(101), "y".repeat(501));
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(screen.getByText("Use 100 characters or fewer for the name.")).toBeTruthy();
    expect(screen.getByText("Use 500 characters or fewer for the description.")).toBeTruthy();
  });

  it("clears the problem once the form is submitted correctly", async () => {
    await render(<NameDescriptionForm noun="bed" submitLabel="Add bed" onSubmit={onSubmit} />);
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));
    expect(screen.getByText("Enter a name for the bed.")).toBeTruthy();

    await fill("Bed A");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(screen.queryByText("Enter a name for the bed.")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("shows the server's reason when it refuses, and keeps what was typed", async () => {
    onSubmit.mockRejectedValue(
      new ApiError(403, "You do not have permission to add a bed to this garden."),
    );
    await render(<NameDescriptionForm noun="bed" submitLabel="Add bed" onSubmit={onSubmit} />);

    await fill("Bed A", "Sunny");
    await fireEvent.press(screen.getByRole("button", { name: "Add bed" }));

    expect(
      await screen.findByText("You do not have permission to add a bed to this garden."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Name").props.value).toBe("Bed A");
  });

  it("offers Cancel only when it is given something to do", async () => {
    const onCancel = jest.fn();
    const { rerender } = await render(
      <NameDescriptionForm noun="bed" submitLabel="Save" onSubmit={onSubmit} />,
    );
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();

    await rerender(
      <NameDescriptionForm noun="bed" submitLabel="Save" onSubmit={onSubmit} onCancel={onCancel} />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
