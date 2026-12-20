import type {RefObject, ReactElement} from 'react'
import type {ThreeElements} from '@react-three/fiber'
import type {Object3D} from 'three'
import type {ThreePortalOptions} from './three.js'

export type CitygatePortalProps = ThreePortalOptions &
  Omit<ThreeElements['group'], 'onClick' | 'ref' | 'onEnter' | 'style'> & {
    walk?: boolean
    traveler?: RefObject<Object3D | null>
  }
export function CitygatePortal(props: CitygatePortalProps): ReactElement
