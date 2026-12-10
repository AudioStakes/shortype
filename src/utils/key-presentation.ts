import KEY_TO_ANNOTATION_MAP from '@/constants/key-to-annotation-map'
import KEY_TO_ICON_ANNOTATION_MAP from '@/constants/key-to-icon-annotation-map'
import KEY_TO_SYMBOL_MAP from '@/constants/key-to-symbol-map'
import SYMBOLIC_KEY_TO_ANNOTATION_MAP from '@/constants/symbolic-key-to-annotation-map'

/** Static keycap presentation, independent of browser keyboard capabilities. */
const keyPresentation = {
  hasSymbol: (key: string) =>
    KEY_TO_SYMBOL_MAP.has(key) || SYMBOLIC_KEY_TO_ANNOTATION_MAP.has(key),
  hasIcon: (key: string) => KEY_TO_ICON_ANNOTATION_MAP.has(key),
  annotationOfIcon: (key: string) => KEY_TO_ICON_ANNOTATION_MAP.get(key),
  symbol: (key: string) => KEY_TO_SYMBOL_MAP.get(key),
  annotationOfSymbol: (key: string) =>
    KEY_TO_ANNOTATION_MAP.get(key) ?? SYMBOLIC_KEY_TO_ANNOTATION_MAP.get(key),
}

export default keyPresentation
