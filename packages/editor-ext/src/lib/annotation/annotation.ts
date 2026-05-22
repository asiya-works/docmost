import { Mark, mergeAttributes } from "@tiptap/core";

export type AnnotationType = "strong" | "fine" | "weak" | "cut";

export const annotationMarkClass = "annotation-mark";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    annotation: {
      setAnnotation: (type: AnnotationType) => ReturnType;
      unsetAnnotation: () => ReturnType;
      toggleAnnotation: (type: AnnotationType) => ReturnType;
    };
  }
}

export const Annotation = Mark.create({
  name: "annotation",
  exitable: true,
  inclusive: false,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      type: {
        default: null,
        parseHTML: (element) =>
          element.getAttribute("data-annotation-type") as AnnotationType | null,
        renderHTML: (attributes) => {
          if (!attributes.type) return {};

          return {
            "data-annotation-type": attributes.type,
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-annotation-type]",
        getAttrs: (el) => {
          const element = el as HTMLSpanElement;
          const type = element.getAttribute("data-annotation-type")?.trim();

          if (!type) return false;

          return { type };
        },
      },
    ];
  },

  addCommands() {
    return {
      setAnnotation:
        (type) =>
        ({ commands }) => {
          return commands.setMark(this.name, { type });
        },
      unsetAnnotation:
        () =>
        ({ commands }) => {
          return commands.unsetMark(this.name);
        },
      toggleAnnotation:
        (type) =>
        ({ editor, commands, state }) => {
          const { from, to } = state.selection;
          if (from === to) return false;

          // Check if the selected range already has this annotation type
          let hasSameType = false;
          state.doc.nodesBetween(from, to, (node) => {
            if (hasSameType) return false;
            const mark = node.marks.find(
              (m) => m.type.name === this.name && m.attrs.type === type,
            );
            if (mark) {
              hasSameType = true;
              return false;
            }
            return true;
          });

          if (hasSameType) {
            return commands.unsetMark(this.name);
          }

          return commands.setMark(this.name, { type });
        },
    };
  },

  renderHTML({ HTMLAttributes }) {
    const annotationType = HTMLAttributes?.["data-annotation-type"] || null;

    if (typeof window === "undefined" || typeof document === "undefined") {
      return [
        "span",
        mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
          class: `annotation-mark annotation-${annotationType}`,
          ...(annotationType && {
            "data-annotation-type": annotationType,
          }),
        }),
        0,
      ];
    }

    const elem = document.createElement("span");
    elem.classList.add("annotation-mark", `annotation-${annotationType}`);

    Object.entries(
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
    ).forEach(([attr, val]) => elem.setAttribute(attr, val));

    return elem;
  },
});
