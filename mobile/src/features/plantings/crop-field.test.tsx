import { fireEvent, render, screen } from "@testing-library/react-native";

import { CropField } from "./crop-field";

describe("CropField", () => {
  it("suggests matching crops and fills the field with the one tapped", async () => {
    const onChangeText = jest.fn();
    await render(<CropField value="tom" onChangeText={onChangeText} />);

    await fireEvent.press(screen.getByRole("button", { name: "Use Tomato" }));

    expect(onChangeText).toHaveBeenCalledWith("Tomato");
  });

  it("passes typing on", async () => {
    const onChangeText = jest.fn();
    await render(<CropField value="" onChangeText={onChangeText} />);

    await fireEvent.changeText(screen.getByLabelText("Crop"), "Okra");

    expect(onChangeText).toHaveBeenCalledWith("Okra");
  });

  it("shows no suggestions for an empty field or a crop typed in full", async () => {
    const { rerender } = await render(<CropField value="" onChangeText={jest.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();

    await rerender(<CropField value="Tomato" onChangeText={jest.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows its error and stops typing at the limit", async () => {
    await render(
      <CropField value="Kale" onChangeText={jest.fn()} maxLength={100} error="Enter the crop." />,
    );

    expect(screen.getByText("Enter the crop.")).toBeTruthy();
    expect(screen.getByLabelText("Crop").props.maxLength).toBe(100);
  });
});
