// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { MigrationMarker, MigrationPinElement } from "../src/maps";

jest.mock("maplibre-gl");
import { Marker } from "maplibre-gl";

afterEach(() => {
  jest.clearAllMocks();
});

const getPath = (pin: MigrationPinElement) => pin.element.querySelector("path");

describe("PinElement", () => {
  test("renders a default pin", () => {
    const pin = new MigrationPinElement();

    expect(pin.element.classList.contains("migration-pin-element")).toStrictEqual(true);
    expect(pin.background).toStrictEqual("#EA4335");
    expect(pin.borderColor).toStrictEqual("#C5221F");
    expect(pin.glyphColor).toBeUndefined();
    expect(pin.glyph).toBeUndefined();
    expect(pin.glyphSrc).toBeUndefined();
    expect(pin.glyphText).toBeUndefined();
    expect(pin.scale).toStrictEqual(1);
    expect(pin.element.style.width).toStrictEqual("26px");
    expect(pin.element.style.height).toStrictEqual("37px");
    expect(getPath(pin).getAttribute("fill")).toStrictEqual("#EA4335");
    expect(getPath(pin).getAttribute("stroke")).toStrictEqual("#C5221F");
    // Default glyph is a circle
    expect(pin.element.querySelector("circle").getAttribute("fill")).toStrictEqual("#B31412");
  });

  test("applies options", () => {
    const pin = new MigrationPinElement({
      background: "blue",
      borderColor: "navy",
      glyphColor: "white",
      glyphText: "A",
      scale: 2,
    });

    expect(getPath(pin).getAttribute("fill")).toStrictEqual("blue");
    expect(getPath(pin).getAttribute("stroke")).toStrictEqual("navy");
    expect(pin.element.style.width).toStrictEqual("52px");
    expect(pin.element.style.height).toStrictEqual("74px");
    expect(pin.element.querySelector("circle")).toBeNull();
    const text = pin.element.querySelector("span");
    expect(text.textContent).toStrictEqual("A");
    expect(text.style.color).toStrictEqual("white");
    expect(text.style.fontSize).toStrictEqual("28px");
  });

  test("re-renders when properties change", () => {
    const pin = new MigrationPinElement();
    pin.background = "green";
    pin.borderColor = "black";
    pin.glyphColor = "yellow";
    pin.scale = 1.5;
    pin.glyphText = "B";

    expect(getPath(pin).getAttribute("fill")).toStrictEqual("green");
    expect(getPath(pin).getAttribute("stroke")).toStrictEqual("black");
    expect(pin.element.style.width).toStrictEqual("39px");
    expect(pin.element.querySelector("span").textContent).toStrictEqual("B");
    expect(pin.element.querySelector("span").style.color).toStrictEqual("yellow");

    pin.background = undefined;
    expect(getPath(pin).getAttribute("fill")).toStrictEqual("#EA4335");
  });

  test("renders a glyph image from glyphSrc", () => {
    const pin = new MigrationPinElement({ glyphSrc: "https://example.com/icon.png" });
    expect(pin.element.querySelector("img").src).toStrictEqual("https://example.com/icon.png");
    expect(pin.glyphSrc).toStrictEqual(new URL("https://example.com/icon.png"));

    pin.glyphSrc = new URL("https://example.com/other.png");
    expect(pin.element.querySelector("img").src).toStrictEqual("https://example.com/other.png");
    expect(pin.glyphSrc.toString()).toStrictEqual("https://example.com/other.png");
  });

  test("supports the deprecated glyph option", () => {
    const textPin = new MigrationPinElement({ glyph: "C" });
    expect(textPin.element.querySelector("span").textContent).toStrictEqual("C");

    const urlPin = new MigrationPinElement({ glyph: new URL("https://example.com/glyph.png") });
    expect(urlPin.element.querySelector("img").src).toStrictEqual("https://example.com/glyph.png");

    const glyphElement = document.createElement("b");
    glyphElement.textContent = "D";
    const elementPin = new MigrationPinElement();
    elementPin.glyph = glyphElement;
    expect(elementPin.glyph).toBe(glyphElement);
    expect(elementPin.element.querySelector("b")).toBe(glyphElement);
  });

  test("glyphText takes precedence over glyph", () => {
    const pin = new MigrationPinElement({ glyph: "X", glyphText: "Y" });
    expect(pin.element.querySelector("span").textContent).toStrictEqual("Y");
  });

  test("can be used as AdvancedMarkerElement content", () => {
    const pin = new MigrationPinElement({ glyphText: "A" });
    new MigrationMarker({ content: pin });

    expect(Marker).toHaveBeenCalledTimes(1);
    expect(Marker).toHaveBeenCalledWith({ element: expect.any(HTMLDivElement), anchor: "bottom" });
    // The pin goes in a plain container so its inline position doesn't override MapLibre's marker positioning
    const container = (Marker as unknown as jest.Mock).mock.calls[0][0].element;
    expect(container.firstChild).toBe(pin.element);
    expect(container.style.position).toStrictEqual("");
  });

  test("its element can be used as AdvancedMarkerElement content", () => {
    const pin = new MigrationPinElement();
    new MigrationMarker({ content: pin.element });

    expect(Marker).toHaveBeenCalledWith({ element: expect.any(HTMLDivElement), anchor: "bottom" });
    expect((Marker as unknown as jest.Mock).mock.calls[0][0].element.firstChild).toBe(pin.element);
  });
});
