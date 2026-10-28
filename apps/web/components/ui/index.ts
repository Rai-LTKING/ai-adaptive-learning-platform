/**
 * Bộ thành phần giao diện web. Quy tắc chữ & thị giác: docs/ui/STYLE.md.
 * Nhãn/tông/icon trạng thái lấy từ `@khoaluanlms/ui-semantics` (dùng chung với mobile).
 */
export { cn } from './cn';
export { iconOf, TONE_CHIP, TONE_SOLID, TONE_STROKE, TONE_TEXT, type Tone } from './tone';
export { ActionMenu, Button, IconButton, SplitButton, type ButtonProps, type MenuItem } from './Button';
export { Avatar, AvatarStack, Chip, DueChip, RoleChip, StatChip, StatusBadge, UserChip, WeightBar, WeightChip } from './Badge';
export { ProgressBar, ProgressRing, SegmentedBar, StackedProgress, Stepper, type Segment } from './Progress';
export { ConfirmDialog, InfoTip, Modal, Popover, Tooltip, useDialogA11y, useEscapeClose, type ConfirmDialogProps } from './Overlay';
export { Alert, Disclosure, EmptyState, ErrorState, FirstUseHint, Skeleton, SkeletonList } from './Feedback';
export { Card, PageHeader, SectionHeader, SegmentedControl, StatTile, Tabs, type TabItem } from './Layout';
export { Field, Input, inputClass, PasswordChecklist, Select, Switch, Textarea } from './Form';
export { DataTable, type Column } from './DataTable';
export { CoverImage, isOptimizableImage } from './CoverImage';
export { ToastProvider, useToast, type ToastTone } from './Toast';
export { CourseCover, CourseProgress, CoverChip, HeroBackdrop, PillTabs, SkeletonCards, SkeletonPage, StatCard, cardSurface, type PillTabItem, type ShowTone } from './Showcase';
