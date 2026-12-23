import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import {
  dropAction,
  type DragItem,
  type DropAction,
  type DropColumn,
} from './dragRules'

export function BoardDnd({
  onDrop,
  children,
}: {
  onDrop: (item: DragItem, action: DropAction) => void
  children: ReactNode
}) {
  const [active, setActive] = useState<DragItem | null>(null)
  // Con el mouse arrastra al moverse; con el dedo hay que mantener apretado,
  // así deslizar sigue haciendo scroll.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  )

  function end({ active: dragged, over }: DragEndEvent) {
    setActive(null)
    const item = dragged.data.current as DragItem | undefined
    if (!item || !over) return
    const action = dropAction(item, over.id as DropColumn)
    if (action) onDrop(item, action)
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setActive(e.active.data.current as DragItem)}
      onDragCancel={() => setActive(null)}
      onDragEnd={end}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {active && <div className="wk-card wk-card--ghost">{active.title}</div>}
      </DragOverlay>
    </DndContext>
  )
}

export function BoardColumn({
  col,
  label,
  children,
}: {
  col: DropColumn
  label: string
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col })
  const item = useDndContext().active?.data.current as DragItem | undefined
  const target = item ? dropAction(item, col) !== null : false
  return (
    <section
      ref={setNodeRef}
      className={`wk-col wk-col--${col}${target ? ' is-target' : ''}${target && isOver ? ' is-over' : ''}`}
      aria-label={label}
    >
      {children}
    </section>
  )
}

// Solo los eventos de arrastre: los botones de la tarjeta siguen siendo la
// forma de hacerlo con teclado.
export function DragCard({
  item,
  disabled,
  className,
  children,
}: {
  item: DragItem
  disabled: boolean
  className: string
  children: ReactNode
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: item.id,
    data: item,
    disabled,
  })
  return (
    <li
      ref={setNodeRef}
      className={`${className} wk-card--drag${isDragging ? ' is-dragging' : ''}`}
      {...listeners}
      onDragStart={(e) => e.preventDefault()}
    >
      {children}
    </li>
  )
}
