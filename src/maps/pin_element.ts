// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Migration version of google.maps.marker.PinElement
// https://developers.google.com/maps/documentation/javascript/reference/advanced-markers#PinElement
//
// Google's PinElement is itself an HTMLElement. This version is a plain class that renders into its `element`
// property instead (Google's deprecated, but still supported, way of using a PinElement), and the migration
// AdvancedMarkerElement accepts either the PinElement or its element as `content`.

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

// Base pin size (in pixels) at scale 1
const PIN_WIDTH = 26;
const PIN_HEIGHT = 37;

// Default colors, chosen to look like Google's default red pin
const DEFAULT_BACKGROUND = "#EA4335";
const DEFAULT_BORDER_COLOR = "#C5221F";
const DEFAULT_GLYPH_COLOR = "#B31412";

// Balloon shape, drawn in a 26x37 view box with the tip at the bottom center
const PIN_PATH = "M13 36 C13 36 1 22.5 1 13 A12 12 0 0 1 25 13 C25 22.5 13 36 13 36 Z";

export interface PinElementOptions {
  background?: string;
  borderColor?: string;
  glyph?: string | Element | URL;
  glyphColor?: string;
  glyphSrc?: string | URL;
  glyphText?: string;
  scale?: number;
}

export class MigrationPinElement {
  #element: HTMLDivElement;
  #background?: string;
  #borderColor?: string;
  #glyph?: string | Element | URL;
  #glyphColor?: string;
  #glyphSrc?: string | URL;
  #glyphText?: string;
  #scale?: number;

  constructor(options?: PinElementOptions) {
    this.#element = document.createElement("div");
    this.#element.classList.add("migration-pin-element");

    this.#background = options?.background;
    this.#borderColor = options?.borderColor;
    this.#glyph = options?.glyph;
    this.#glyphColor = options?.glyphColor;
    this.#glyphSrc = options?.glyphSrc;
    this.#glyphText = options?.glyphText;
    this.#scale = options?.scale;

    this.#render();
  }

  // The DOM element backing the view
  get element(): HTMLElement {
    return this.#element;
  }

  get background(): string {
    return this.#background ?? DEFAULT_BACKGROUND;
  }

  set background(value: string | undefined) {
    this.#background = value;
    this.#render();
  }

  get borderColor(): string {
    return this.#borderColor ?? DEFAULT_BORDER_COLOR;
  }

  set borderColor(value: string | undefined) {
    this.#borderColor = value;
    this.#render();
  }

  get glyph(): string | Element | URL | undefined {
    return this.#glyph;
  }

  set glyph(value: string | Element | URL | undefined) {
    this.#glyph = value;
    this.#render();
  }

  get glyphColor(): string | undefined {
    return this.#glyphColor;
  }

  set glyphColor(value: string | undefined) {
    this.#glyphColor = value;
    this.#render();
  }

  get glyphSrc(): URL | undefined {
    if (this.#glyphSrc === undefined) {
      return undefined;
    }
    return this.#glyphSrc instanceof URL ? this.#glyphSrc : new URL(this.#glyphSrc, document.baseURI);
  }

  set glyphSrc(value: string | URL | undefined) {
    this.#glyphSrc = value;
    this.#render();
  }

  get glyphText(): string | undefined {
    return this.#glyphText;
  }

  set glyphText(value: string | undefined) {
    this.#glyphText = value;
    this.#render();
  }

  get scale(): number {
    return this.#scale ?? 1;
  }

  set scale(value: number | undefined) {
    this.#scale = value;
    this.#render();
  }

  #render(): void {
    const width = PIN_WIDTH * this.scale;
    const height = PIN_HEIGHT * this.scale;

    this.#element.replaceChildren();
    this.#element.style.position = "relative";
    this.#element.style.width = `${width}px`;
    this.#element.style.height = `${height}px`;

    const svg = document.createElementNS(SVG_NAMESPACE, "svg");
    svg.setAttribute("width", `${width}`);
    svg.setAttribute("height", `${height}`);
    svg.setAttribute("viewBox", `0 0 ${PIN_WIDTH} ${PIN_HEIGHT}`);

    const path = document.createElementNS(SVG_NAMESPACE, "path");
    path.setAttribute("d", PIN_PATH);
    path.setAttribute("fill", this.background);
    path.setAttribute("stroke", this.borderColor);
    path.setAttribute("stroke-width", "1");
    svg.appendChild(path);
    this.#element.appendChild(svg);

    const glyphElement = this.#createGlyphElement(svg);
    if (glyphElement) {
      // Center the glyph in the round part of the pin
      glyphElement.style.position = "absolute";
      glyphElement.style.left = "50%";
      glyphElement.style.top = `${13 * this.scale}px`;
      glyphElement.style.transform = "translate(-50%, -50%)";
      this.#element.appendChild(glyphElement);
    }
  }

  // Returns the glyph as an HTML element to place over the pin, or draws the default glyph (a circle) into the svg
  #createGlyphElement(svg: SVGSVGElement): HTMLElement | undefined {
    const glyphColor = this.#glyphColor ?? DEFAULT_GLYPH_COLOR;

    // glyphText and glyphSrc take precedence over the deprecated glyph option
    let glyphText = this.#glyphText;
    let glyphSrc = this.#glyphSrc;
    let glyphNode: Element | undefined;
    if (glyphText === undefined && glyphSrc === undefined && this.#glyph !== undefined) {
      if (typeof this.#glyph === "string") {
        glyphText = this.#glyph;
      } else if (this.#glyph instanceof URL) {
        glyphSrc = this.#glyph;
      } else {
        glyphNode = this.#glyph;
      }
    }

    if (glyphNode) {
      const wrapper = document.createElement("div");
      wrapper.appendChild(glyphNode);
      return wrapper;
    }

    if (glyphSrc !== undefined) {
      const img = document.createElement("img");
      img.src = glyphSrc.toString();
      const size = 14 * this.scale;
      img.style.width = `${size}px`;
      img.style.height = `${size}px`;
      img.style.objectFit = "contain";
      return img;
    }

    if (glyphText !== undefined) {
      const text = document.createElement("span");
      text.textContent = glyphText;
      text.style.color = glyphColor;
      text.style.fontFamily = "Roboto, Arial, sans-serif";
      text.style.fontSize = `${14 * this.scale}px`;
      text.style.fontWeight = "500";
      text.style.lineHeight = "1";
      text.style.whiteSpace = "nowrap";
      return text;
    }

    // Default glyph is a small circle
    const circle = document.createElementNS(SVG_NAMESPACE, "circle");
    circle.setAttribute("cx", "13");
    circle.setAttribute("cy", "13");
    circle.setAttribute("r", "5");
    circle.setAttribute("fill", glyphColor);
    svg.appendChild(circle);
    return undefined;
  }
}
