import { describe, expect, it } from "vitest";
import { formToJson } from "./form";

describe("formToJson", () => {
  it("trims text and removes empty optional fields", () => {
    const form = document.createElement("form");
    form.innerHTML = `
      <input name="name" value="  North Star  " />
      <input name="email" value="" />
      <input name="quantity" value="4" />
    `;

    expect(formToJson(form)).toEqual({
      name: "North Star",
      quantity: "4"
    });
  });
});
