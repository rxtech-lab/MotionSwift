// Yoga uses NS_ENUM on Apple platforms and plain C enums on Linux.
#if os(Linux)
import yoga

extension YGDirection {
  static let LTR = YGDirectionLTR
}

extension YGMeasureMode {
  static let exactly = YGMeasureModeExactly
  static let undefined = YGMeasureModeUndefined
}

extension YGEdge {
  static let bottom = YGEdgeBottom
  static let left = YGEdgeLeft
  static let right = YGEdgeRight
  static let top = YGEdgeTop
}

extension YGBoxSizing {
  static let contentBox = YGBoxSizingContentBox
}

extension YGGutter {
  static let all = YGGutterAll
  static let column = YGGutterColumn
  static let row = YGGutterRow
}

extension YGFlexDirection {
  static let column = YGFlexDirectionColumn
  static let columnReverse = YGFlexDirectionColumnReverse
  static let row = YGFlexDirectionRow
  static let rowReverse = YGFlexDirectionRowReverse
}

extension YGPositionType {
  static let absolute = YGPositionTypeAbsolute
  static let relative = YGPositionTypeRelative
}

extension YGDisplay {
  static let none = YGDisplayNone
}

extension YGAlign {
  static let baseline = YGAlignBaseline
  static let center = YGAlignCenter
  static let flexEnd = YGAlignFlexEnd
  static let flexStart = YGAlignFlexStart
  static let stretch = YGAlignStretch
}

extension YGJustify {
  static let center = YGJustifyCenter
  static let flexEnd = YGJustifyFlexEnd
  static let flexStart = YGJustifyFlexStart
  static let spaceAround = YGJustifySpaceAround
  static let spaceBetween = YGJustifySpaceBetween
  static let spaceEvenly = YGJustifySpaceEvenly
}

extension YGWrap {
  static let noWrap = YGWrapNoWrap
  static let wrap = YGWrapWrap
}
#endif
