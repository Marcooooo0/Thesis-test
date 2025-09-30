"use client"

import { useState, useMemo, useCallback } from "react"
import { Canvas } from "@react-three/fiber"
import { OrbitControls, Grid, Html, Environment } from "@react-three/drei"
import * as THREE from "three" // Import THREE for geometry creation
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { AlertTriangle, Home, Calculator, Eye, Sun, Moon, Plus, Trash2, Move } from "lucide-react"
import FloorPlanDesigner from "./floor-plan-designer"
import PlotValidator from "./plot-validator"
import ProjectManager from "./project-manager"

// Types and Interfaces
interface Point2D {
  x: number
  z: number
}

interface Wall {
  id: string
  start: Point2D
  end: Point2D
  height: number
  thickness: number
  windows: Window[]
  doors: Door[]
  material: string
  color: string // Added color property for walls
}

interface Window {
  id: string
  position: number // 0-1 along wall
  width: number
  height: number
  style: "rectangular" | "arched" | "bay" | "sliding" | "casement" | "awning" // Added more window styles
  sillHeight: number
  color: string // Added color property
}

interface Door {
  id: string
  position: number
  width: number
  height: number
  style: "single" | "double" | "sliding" | "french" | "bifold" | "pocket" // Added more door styles
  color: string // Added color property
}

interface FloorPlan {
  walls: Wall[]
  totalArea: number
  plotBounds: { width: number; depth: number }
  floors: Floor[] // Added floors array
  roofStyle: "gabled" | "mono" | "flat" | "hip" // Added roof style options
  roofColor: string // Added roof color
}

interface Floor {
  id: string
  level: number
  height: number
  walls: Wall[]
  beams: Beam[] // Added beams for structural support
}

interface Beam {
  id: string
  start: Point2D
  end: Point2D
  height: number
  width: number
  depth: number
  material: string
  color: string
}

interface MaterialEstimate {
  concrete: { volume: number; cost: number }
  steel: { weight: number; cost: number }
  blocks: { count: number; cost: number }
  roofing: { area: number; cost: number }
  windows: { count: number; cost: number }
  doors: { count: number; cost: number }
  beams: { count: number; cost: number } // Added beam costs
  labor: { cost: number }
  total: number
}

// Material rates (Philippine Peso)
const MATERIAL_RATES = {
  concrete_per_m3: 4500,
  steel_per_kg: 75,
  blocks_per_piece: 15,
  blocks_per_m2: 12.5,
  roofing_per_m2: 350,
  window_per_m2: 2500,
  door_per_piece: 8000,
  beam_per_m: 1200, // Added beam cost per meter
  labor_per_m2: 1200,
  foundation_per_m: 800,
}

// Utility functions
function calculateDistance(p1: Point2D, p2: Point2D): number {
  return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.z - p1.z, 2))
}

function calculateWallArea(wall: Wall): number {
  const length = calculateDistance(wall.start, wall.end)
  return length * wall.height
}

function calculatePolygonArea(points: Point2D[]): number {
  if (points.length < 3) return 0
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length
    area += points[i].x * points[j].z
    area -= points[j].x * points[i].z
  }
  return Math.abs(area) / 2
}

function generateId(): string {
  return Math.random().toString(36).substr(2, 9)
}

// 3D Components with enhanced visualization

function WallMesh({
  wall,
  isSelected,
  onClick,
  isFromLowerFloor = false,
}: {
  wall: Wall
  isSelected: boolean
  onClick: () => void
  isFromLowerFloor?: boolean
}) {
  const length = calculateDistance(wall.start, wall.end)
  const midX = (wall.start.x + wall.end.x) / 2
  const midZ = (wall.start.z + wall.end.z) / 2
  const angle = Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x)

  const wallColor = isFromLowerFloor
    ? "#9ca3af" // Gray color for lower floor walls
    : isSelected
      ? "#3b82f6"
      : wall.color

  return (
    <group>
      {/* Main wall with conditional color */}
      <mesh
        position={[midX, wall.height / 2, midZ]}
        rotation={[0, -angle, 0]}
        onClick={onClick}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[length, wall.height, wall.thickness]} />
        <meshStandardMaterial
          color={wallColor}
          metalness={wall.material === "concrete" ? 0.1 : 0.0}
          roughness={wall.material === "wood" ? 0.8 : 0.9}
          opacity={isFromLowerFloor ? 0.7 : 1.0}
          transparent={isFromLowerFloor}
        />
      </mesh>

      {/* Only show windows/doors for current floor walls, not lower floor reference walls */}
      {!isFromLowerFloor && (
        <>
          {/* Enhanced windows with proper cutouts and frames */}
          {wall.windows.map((window) => {
            const windowX = wall.start.x + (wall.end.x - wall.start.x) * window.position
            const windowZ = wall.start.z + (wall.end.z - wall.start.z) * window.position
            const windowY = window.sillHeight + window.height / 2

            return (
              <group key={window.id}>
                {/* Window opening (actual cutout effect using CSG-like approach) */}
                <mesh position={[windowX, windowY, windowZ]} rotation={[0, -angle, 0]}>
                  <boxGeometry args={[window.width + 0.02, window.height + 0.02, wall.thickness + 0.02]} />
                  <meshStandardMaterial color="#000000" transparent opacity={0} />
                </mesh>

                {/* Window glass */}
                <mesh position={[windowX, windowY, windowZ]} rotation={[0, -angle, 0]} castShadow>
                  <boxGeometry args={[window.width - 0.05, window.height - 0.05, 0.02]} />
                  <meshStandardMaterial color="#87CEEB" transparent opacity={0.6} />
                </mesh>

                {/* Window frame */}
                <mesh position={[windowX, windowY, windowZ]} rotation={[0, -angle, 0]}>
                  <boxGeometry args={[window.width, window.height, 0.08]} />
                  <meshStandardMaterial color={window.color} />
                </mesh>

                {/* Window sill */}
                <mesh position={[windowX, window.sillHeight - 0.05, windowZ]} rotation={[0, -angle, 0]}>
                  <boxGeometry args={[window.width + 0.1, 0.1, 0.15]} />
                  <meshStandardMaterial color={window.color} />
                </mesh>

                {/* Window style-specific elements */}
                {window.style === "arched" && (
                  <mesh position={[windowX, windowY + window.height / 2, windowZ]} rotation={[0, -angle, 0]}>
                    <cylinderGeometry args={[window.width / 2, window.width / 2, 0.05, 16, 1, false, 0, Math.PI]} />
                    <meshStandardMaterial color={window.color} />
                  </mesh>
                )}

                {window.style === "bay" && (
                  <group>
                    <mesh position={[windowX, windowY, windowZ + 0.3]} rotation={[0, -angle, 0]}>
                      <boxGeometry args={[window.width * 0.8, window.height, 0.6]} />
                      <meshStandardMaterial color="#87CEEB" transparent opacity={0.4} />
                    </mesh>
                  </group>
                )}
              </group>
            )
          })}

          {/* Enhanced doors with proper cutouts and frames */}
          {wall.doors.map((door) => {
            const doorX = wall.start.x + (wall.end.x - wall.start.x) * door.position
            const doorZ = wall.start.z + (wall.end.z - wall.start.z) * door.position
            const doorY = door.height / 2

            return (
              <group key={door.id}>
                {/* Door opening (actual cutout) */}
                <mesh position={[doorX, doorY, doorZ]} rotation={[0, -angle, 0]}>
                  <boxGeometry args={[door.width + 0.02, door.height + 0.02, wall.thickness + 0.02]} />
                  <meshStandardMaterial color="#000000" transparent opacity={0} />
                </mesh>

                {/* Door panel */}
                <mesh
                  position={[doorX - door.width * 0.25, doorY, doorZ]}
                  rotation={[0, -angle + Math.PI * 0.2, 0]}
                  castShadow
                >
                  <boxGeometry args={[door.width - 0.05, door.height - 0.05, 0.05]} />
                  <meshStandardMaterial color={door.color} />
                </mesh>

                {/* Door frame */}
                <group>
                  {/* Top frame */}
                  <mesh position={[doorX, doorY + door.height / 2, doorZ]} rotation={[0, -angle, 0]}>
                    <boxGeometry args={[door.width + 0.1, 0.1, 0.15]} />
                    <meshStandardMaterial color="#654321" />
                  </mesh>
                  {/* Side frames */}
                  <mesh position={[doorX - door.width / 2 - 0.05, doorY, doorZ]} rotation={[0, -angle, 0]}>
                    <boxGeometry args={[0.1, door.height, 0.15]} />
                    <meshStandardMaterial color="#654321" />
                  </mesh>
                  <mesh position={[doorX + door.width / 2 + 0.05, doorY, doorZ]} rotation={[0, -angle, 0]}>
                    <boxGeometry args={[0.1, door.height, 0.15]} />
                    <meshStandardMaterial color="#654321" />
                  </mesh>
                </group>

                {/* Door handle */}
                <mesh position={[doorX - door.width * 0.1, doorY - 0.2, doorZ + 0.1]} rotation={[0, -angle, 0]}>
                  <cylinderGeometry args={[0.02, 0.02, 0.1]} />
                  <meshStandardMaterial color="#FFD700" metalness={0.8} roughness={0.2} />
                </mesh>

                {/* Door style variations */}
                {door.style === "double" && (
                  <mesh
                    position={[doorX + door.width * 0.25, doorY, doorZ]}
                    rotation={[0, -angle - Math.PI * 0.2, 0]}
                    castShadow
                  >
                    <boxGeometry args={[door.width - 0.05, door.height - 0.05, 0.05]} />
                    <meshStandardMaterial color={door.color} />
                  </mesh>
                )}
              </group>
            )
          })}
        </>
      )}
    </group>
  )
}

function FloorMesh({ floorPlan }: { floorPlan: FloorPlan }) {
  if (floorPlan.floors.length === 0) return null

  const getFloorArea = (walls: Wall[]) => {
    if (walls.length === 0) return null

    // Calculate the bounding box of walls for this floor
    const xs: number[] = []
    const zs: number[] = []
    walls.forEach((wall) => {
      xs.push(wall.start.x, wall.end.x)
      zs.push(wall.start.z, wall.end.z)
    })

    if (xs.length === 0) return null

    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minZ = Math.min(...zs)
    const maxZ = Math.max(...zs)
    const width = maxX - minX
    const depth = maxZ - minZ
    const centerX = (minX + maxX) / 2
    const centerZ = (minZ + maxZ) / 2

    return { width, depth, centerX, centerZ }
  }

  return (
    <group>
      {/* Base ground */}
      <mesh position={[0, -0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[floorPlan.plotBounds.width + 2, floorPlan.plotBounds.depth + 2]} />
        <meshStandardMaterial color="#8B7355" />
      </mesh>

      {/* Render each floor properly stacked */}
      {floorPlan.floors.map((floor, index) => {
        const floorBaseHeight = floorPlan.floors
          .filter((f) => f.level < floor.level)
          .reduce((sum, f) => sum + f.height, 0)

        const floorArea = getFloorArea(floor.walls)

        return (
          <group key={floor.id} position={[0, floorBaseHeight, 0]}>
            {/* Floor slab - only covers walled area */}
            {floorArea && (
              <>
                <mesh
                  position={[floorArea.centerX, 0, floorArea.centerZ]}
                  rotation={[Math.PI / 2, 0, 0]}
                  receiveShadow
                >
                  <planeGeometry args={[floorArea.width + 0.5, floorArea.depth + 0.5]} />
                  <meshStandardMaterial color={floor.level === 1 ? "#f9fafb" : "#e5e7eb"} side={THREE.DoubleSide} />
                </mesh>

                {/* Floor ceiling (except for top floor) */}
                {floor.level < Math.max(...floorPlan.floors.map((f) => f.level)) && (
                  <mesh
                    position={[floorArea.centerX, floor.height - 0.05, floorArea.centerZ]}
                    rotation={[-Math.PI / 2, 0, 0]}
                    receiveShadow
                  >
                    <planeGeometry args={[floorArea.width + 0.5, floorArea.depth + 0.5]} />
                    <meshStandardMaterial color="#f3f4f6" />
                  </mesh>
                )}
              </>
            )}

            {/* Walls for this floor */}
            {floor.walls.map((wall) => (
              <WallMesh key={wall.id} wall={{ ...wall, height: floor.height }} isSelected={false} onClick={() => {}} />
            ))}
          </group>
        )
      })}
    </group>
  )
}

function RoofMesh({ floorPlan }: { floorPlan: FloorPlan }) {
  const { roofGeometry, totalBuildingHeight } = useMemo(() => {
    const highestFloor = floorPlan.floors.reduce(
      (max, floor) => (floor.level > max.level ? floor : max),
      floorPlan.floors[0],
    )

    const topFloorWalls = highestFloor?.walls || []

    if (topFloorWalls.length === 0) {
      return {
        roofGeometry: null,
        totalBuildingHeight: 0,
      }
    }

    // Collect all wall points to form the building perimeter
    const wallPoints: Point2D[] = []
    const wallSegments: { start: Point2D; end: Point2D }[] = []

    topFloorWalls.forEach((wall) => {
      wallSegments.push({ start: wall.start, end: wall.end })
      wallPoints.push(wall.start, wall.end)
    })

    if (wallPoints.length === 0) {
      return { roofGeometry: null, totalBuildingHeight: 0 }
    }

    // Create ordered perimeter points by connecting wall segments
    const orderedPoints: Point2D[] = []
    const usedSegments = new Set<number>()

    // Start with first wall
    if (wallSegments.length > 0) {
      orderedPoints.push(wallSegments[0].start, wallSegments[0].end)
      usedSegments.add(0)

      let currentPoint = wallSegments[0].end

      // Connect remaining walls
      while (usedSegments.size < wallSegments.length) {
        let foundConnection = false

        for (let i = 0; i < wallSegments.length; i++) {
          if (usedSegments.has(i)) continue

          const segment = wallSegments[i]
          const tolerance = 0.1

          // Check if this segment connects to current point
          if (
            Math.abs(segment.start.x - currentPoint.x) < tolerance &&
            Math.abs(segment.start.z - currentPoint.z) < tolerance
          ) {
            orderedPoints.push(segment.end)
            currentPoint = segment.end
            usedSegments.add(i)
            foundConnection = true
            break
          } else if (
            Math.abs(segment.end.x - currentPoint.x) < tolerance &&
            Math.abs(segment.end.z - currentPoint.z) < tolerance
          ) {
            orderedPoints.push(segment.start)
            currentPoint = segment.start
            usedSegments.add(i)
            foundConnection = true
            break
          }
        }

        if (!foundConnection) break
      }
    }

    // If we couldn't create a proper perimeter, fall back to convex hull approach
    if (orderedPoints.length < 3) {
      // Simple bounding box with small overhang as fallback
      const xs = wallPoints.map((p) => p.x)
      const zs = wallPoints.map((p) => p.z)

      const minX = Math.min(...xs)
      const maxX = Math.max(...xs)
      const minZ = Math.min(...zs)
      const maxZ = Math.max(...zs)

      const overhang = 0.2
      orderedPoints.length = 0
      orderedPoints.push(
        { x: minX - overhang, z: minZ - overhang },
        { x: maxX + overhang, z: minZ - overhang },
        { x: maxX + overhang, z: maxZ + overhang },
        { x: minX - overhang, z: maxZ + overhang },
      )
    }

    const totalHeight = floorPlan.floors.reduce((sum, floor) => sum + floor.height, 0)

    return {
      roofGeometry: {
        points: orderedPoints,
        wallPoints: wallPoints,
      },
      totalBuildingHeight: totalHeight,
    }
  }, [floorPlan.floors])

  if (!roofGeometry) return null

  const roofBaseHeight = totalBuildingHeight + 0.05

  return (
    <group>
      <mesh position={[0, roofBaseHeight, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <shapeGeometry args={[new THREE.Shape(roofGeometry.points.map((p) => new THREE.Vector2(p.x, p.z)))]} />
        <meshStandardMaterial color={floorPlan.roofColor} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

function PlotBoundary({ width, depth }: { width: number; depth: number }) {
  const points = [
    [-width / 2, 0, -depth / 2],
    [width / 2, 0, -depth / 2],
    [width / 2, 0, depth / 2],
    [-width / 2, 0, depth / 2],
    [-width / 2, 0, -depth / 2],
  ]

  return (
    <group>
      {points.slice(0, -1).map((point, i) => {
        const nextPoint = points[i + 1]
        const midX = (point[0] + nextPoint[0]) / 2
        const midZ = (point[2] + nextPoint[2]) / 2
        const length = Math.sqrt(Math.pow(nextPoint[0] - point[0], 2) + Math.pow(nextPoint[2] - point[2], 2))
        const angle = Math.atan2(nextPoint[2] - point[2], nextPoint[0] - point[0])

        return (
          <mesh key={i} position={[midX, 0.1, midZ]} rotation={[0, -angle, 0]}>
            <boxGeometry args={[length, 0.2, 0.05]} />
            <meshStandardMaterial color="#ef4444" />
          </mesh>
        )
      })}

      <Html position={[0, 1, -depth / 2 - 1]} center>
        <div className="bg-red-500 text-white px-2 py-1 rounded text-sm font-medium">
          Plot Boundary: {width}m × {depth}m ({width * depth} sqm)
        </div>
      </Html>
    </group>
  )
}

// Main Component
export default function AdvancedHouseBuilder() {
  // State management
  const [floorPlan, setFloorPlan] = useState<FloorPlan>({
    walls: [],
    totalArea: 0,
    plotBounds: { width: 20, depth: 10 }, // 200 sqm default
    floors: [{ id: generateId(), level: 1, height: 3, walls: [] }], // Removed beams array
    roofStyle: "flat", // Default to flat roof only
    roofColor: "#8B4513", // Added roof color
  })

  const [selectedWallId, setSelectedWallId] = useState<string | null>(null)
  // const [selectedBeamId, setSelectedBeamId] = useState<string | null>(null) // Removed beam selection
  const [selectedTool, setSelectedTool] = useState<"select" | "wall">("select") // Removed beam tool
  const [currentFloor, setCurrentFloor] = useState(1) // Added current floor tracking

  const [wallVisibility, setWallVisibility] = useState<Record<number, boolean>>({})

  // Wall creation state
  const [wallHeight, setWallHeight] = useState(3)
  const [wallThickness, setWallThickness] = useState(0.15)
  const [wallMaterial, setWallMaterial] = useState("concrete")
  const [wallColor, setWallColor] = useState("#d1d5db") // Added wall color

  // Removed beam-related state
  // const [beamWidth, setBeamWidth] = useState(0.2)
  // const [beamDepth, setBeamDepth] = useState(0.3)
  // const [beamMaterial, setBeamMaterial] = useState("concrete")
  // const [beamColor, setBeamColor] = useState("#666666")

  // Visualization settings
  const [showRoof, setShowRoof] = useState(true)
  const [showEnvironment, setShowEnvironment] = useState(true)
  // const [showBeams, setShowBeams] = useState(true) // Added beam visibility toggle - Removed
  const [lightingMode, setLightingMode] = useState<"day" | "night">("day")
  const [cameraMode, setCameraMode] = useState<"orbit" | "walkthrough">("orbit")

  // Validation
  const maxPlotArea = 200 // sqm
  const currentPlotArea = floorPlan.plotBounds.width * floorPlan.plotBounds.depth
  const isPlotValid = currentPlotArea <= maxPlotArea

  // Calculate total built area (considering all floors)
  const totalBuiltArea = useMemo(() => {
    let area = 0
    floorPlan.floors.forEach((floor) => {
      // This calculation needs to be more sophisticated, considering room definitions per floor
      // For now, we'll approximate based on plot bounds if no specific room data exists per floor
      area += floorPlan.plotBounds.width * floorPlan.plotBounds.depth // Placeholder
    })
    // A more accurate calculation would sum up areas of defined rooms on each floor.
    // Since rooms are removed, we'll use a simplified approach for now.
    return (
      floorPlan.floors.reduce(
        (sum, floor) => sum + floor.walls.reduce((wallSum, wall) => wallSum + calculateWallArea(wall), 0),
        0,
      ) / 3
    ) // Rough estimate
  }, [floorPlan.floors, floorPlan.plotBounds])

  // Material estimation
  const [estimate, setEstimate] = useState<MaterialEstimate | null>(null) // Initialize estimate state

  const calculateEstimate = useCallback((): MaterialEstimate => {
    let totalWallArea = 0
    let totalWallLength = 0
    let totalWindowCount = 0
    let totalWindowArea = 0
    let totalDoorCount = 0

    floorPlan.floors.forEach((floor) => {
      floor.walls.forEach((wall) => {
        totalWallArea += calculateWallArea(wall)
        totalWallLength += calculateDistance(wall.start, wall.end)
        totalWindowCount += wall.windows.length
        totalWindowArea += wall.windows.reduce((sum, w) => sum + w.width * w.height, 0)
        totalDoorCount += wall.doors.length
      })
    })

    const concrete = {
      volume: totalBuiltArea * 0.15 + totalWallLength * wallThickness * wallHeight, // Foundation + Walls
      cost: 0,
    }
    concrete.cost = concrete.volume * MATERIAL_RATES.concrete_per_m3

    const steel = {
      weight: totalBuiltArea * 25 + totalWallLength * 8, // Reinforcement estimate
      cost: 0,
    }
    steel.cost = steel.weight * MATERIAL_RATES.steel_per_kg

    const blocks = {
      count: Math.ceil(totalWallArea * MATERIAL_RATES.blocks_per_m2),
      cost: 0,
    }
    blocks.cost = blocks.count * MATERIAL_RATES.blocks_per_piece

    const roofing = {
      area: totalBuiltArea * 1.2, // 20% overhang
      cost: 0,
    }
    roofing.cost = roofing.area * MATERIAL_RATES.roofing_per_m2

    const windows = {
      count: totalWindowCount,
      cost: totalWindowArea * MATERIAL_RATES.window_per_m2,
    }

    const doors = {
      count: totalDoorCount,
      cost: totalDoorCount * MATERIAL_RATES.door_per_piece,
    }

    const labor = {
      cost: totalBuiltArea * MATERIAL_RATES.labor_per_m2,
    }

    const total = concrete.cost + steel.cost + blocks.cost + roofing.cost + windows.cost + doors.cost + labor.cost

    return { concrete, steel, blocks, roofing, windows, doors, beams: { count: 0, cost: 0 }, labor, total }
  }, [floorPlan, wallHeight, wallThickness, totalBuiltArea])

  // Event handlers
  const handlePlotResize = (dimension: "width" | "depth", value: number) => {
    const newBounds = { ...floorPlan.plotBounds, [dimension]: value }
    if (newBounds.width * newBounds.depth <= maxPlotArea) {
      setFloorPlan((prev) => ({ ...prev, plotBounds: newBounds }))
    }
  }

  const getFloor1Footprint = (floorPlan: FloorPlan) => {
    const floor1 = floorPlan.floors.find((f) => f.level === 1)
    if (!floor1 || floor1.walls.length === 0) return null

    const xs: number[] = []
    const zs: number[] = []
    floor1.walls.forEach((wall) => {
      xs.push(wall.start.x, wall.end.x)
      zs.push(wall.start.z, wall.end.z)
    })

    if (xs.length === 0) return null

    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minZ = Math.min(...zs)
    const maxZ = Math.max(...zs)

    return { minX, maxX, minZ, maxZ }
  }

  const isPointWithinBounds = (point: Point2D): boolean => {
    const halfWidth = floorPlan.plotBounds.width / 2
    const halfDepth = floorPlan.plotBounds.depth / 2
    const withinPlot = point.x >= -halfWidth && point.x <= halfWidth && point.z >= -halfDepth && point.z <= halfDepth

    if (currentFloor > 1) {
      const floor1Footprint = getFloor1Footprint(floorPlan)
      if (floor1Footprint) {
        const withinFloor1 =
          point.x >= floor1Footprint.minX &&
          point.x <= floor1Footprint.maxX &&
          point.z >= floor1Footprint.minZ &&
          point.z <= floor1Footprint.maxZ
        return withinPlot && withinFloor1
      }
    }

    return withinPlot
  }

  const addWall = (start: Point2D, end: Point2D, floorLevel: number) => {
    // Validate that both points are within plot boundaries
    if (!isPointWithinBounds(start) || !isPointWithinBounds(end)) {
      console.log("[v0] Wall placement rejected: outside plot boundaries")
      return
    }

    const newWall: Wall = {
      id: generateId(),
      start,
      end,
      height: wallHeight,
      thickness: wallThickness,
      windows: [],
      doors: [],
      material: wallMaterial,
      color: wallColor, // Use the current wall color state
    }

    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.map((floor) =>
        floor.level === floorLevel ? { ...floor, walls: [...floor.walls, newWall] } : floor,
      ),
    }))
  }

  const updateWindowPosition = (wallId: string, windowId: string, newPosition: number, floorLevel: number) => {
    // Clamp position between 0.1 and 0.9 to keep windows away from wall edges
    const clampedPosition = Math.max(0.1, Math.min(0.9, newPosition))

    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.map((floor) =>
        floor.level === floorLevel
          ? {
              ...floor,
              walls: floor.walls.map((wall) =>
                wall.id === wallId
                  ? {
                      ...wall,
                      windows: wall.windows.map((window) =>
                        window.id === windowId ? { ...window, position: clampedPosition } : window,
                      ),
                    }
                  : wall,
              ),
            }
          : floor,
      ),
    }))
  }

  const updateDoorPosition = (wallId: string, doorId: string, newPosition: number, floorLevel: number) => {
    // Clamp position between 0.1 and 0.9 to keep doors away from wall edges
    const clampedPosition = Math.max(0.1, Math.min(0.9, newPosition))

    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.map((floor) =>
        floor.level === floorLevel
          ? {
              ...floor,
              walls: floor.walls.map((wall) =>
                wall.id === wallId
                  ? {
                      ...wall,
                      doors: wall.doors.map((door) =>
                        door.id === doorId ? { ...door, position: clampedPosition } : door,
                      ),
                    }
                  : wall,
              ),
            }
          : floor,
      ),
    }))
  }

  const addWindow = (wallId: string, floorLevel: number) => {
    const newWindow: Window = {
      id: generateId(),
      position: 0.5,
      width: 1.2,
      height: 1.0,
      style: "rectangular",
      sillHeight: 0.9,
      color: "#8B4513", // Default brown frame
    }

    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.map((floor) =>
        floor.level === floorLevel
          ? {
              ...floor,
              walls: floor.walls.map((wall) =>
                wall.id === wallId ? { ...wall, windows: [...wall.windows, newWindow] } : wall,
              ),
            }
          : floor,
      ),
    }))
  }

  const addDoor = (wallId: string, floorLevel: number) => {
    const newDoor: Door = {
      id: generateId(),
      position: 0.5,
      width: 0.9,
      height: 2.1,
      style: "single",
      color: "#8B4513", // Default brown door
    }

    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.map((floor) =>
        floor.level === floorLevel
          ? {
              ...floor,
              walls: floor.walls.map((wall) =>
                wall.id === wallId ? { ...wall, doors: [...wall.doors, newDoor] } : wall,
              ),
            }
          : floor,
      ),
    }))
  }

  // Removed addBeam function
  // const addBeam = (start: Point2D, end: Point2D, floorLevel: number) => { ... }

  // Removed deleteBeam function
  // const deleteBeam = (beamId: string, floorLevel: number) => { ... }

  const addFloor = () => {
    const newFloor: Floor = {
      id: generateId(),
      level: floorPlan.floors.length + 1,
      height: 3,
      walls: [],
    }

    setFloorPlan((prev) => ({
      ...prev,
      floors: [...prev.floors, newFloor],
    }))
  }

  const deleteFloor = (floorLevel: number) => {
    if (floorPlan.floors.length <= 1) return // Don't delete the last floor

    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.filter((floor) => floor.level !== floorLevel),
    }))

    if (currentFloor === floorLevel) {
      setCurrentFloor(1)
    }
  }

  const deleteWall = (wallId: string, floorLevel: number) => {
    setFloorPlan((prev) => ({
      ...prev,
      floors: prev.floors.map((floor) =>
        floor.level === floorLevel ? { ...floor, walls: floor.walls.filter((wall) => wall.id !== wallId) } : floor,
      ),
    }))
    setSelectedWallId(null)
  }

  const handleWallSelect = (wallId: string | null, floorLevel: number) => {
    console.log("[v0] Wall clicked:", wallId, "on floor:", floorLevel)
    console.log("[v0] Currently selected:", selectedWallId, "on floor:", currentFloor)

    if (selectedWallId === wallId && currentFloor === floorLevel) {
      // Clicking the same wall on the same floor - deselect it
      setSelectedWallId(null)
      console.log("[v0] Wall deselected")
    } else {
      // Select the new wall and switch to its floor
      setSelectedWallId(wallId)
      if (wallId) {
        setCurrentFloor(floorLevel)
        console.log("[v0] Wall selected and switched to floor:", floorLevel)
      }
    }
  }

  // Removed RoomManager and related functionality
  // const handleRoomsChange = useCallback((rooms: Room[]) => {
  //   setFloorPlan((prev) => ({
  //     ...prev,
  //     rooms,
  //     totalArea: rooms.reduce((sum, room) => sum + room.area, 0),
  //   }))
  // }, [])

  const currentFloorData = floorPlan.floors.find((floor) => floor.level === currentFloor)
  const selectedWall = currentFloorData?.walls.find((wall) => wall.id === selectedWallId)
  // const selectedBeam = currentFloorData?.beams.find((beam) => beam.id === selectedBeamId) // Removed

  return (
    <div className="w-full h-screen flex bg-white">
      {/* 3D Viewport */}
      <div className="flex-1 relative">
        <Canvas camera={{ position: [15, 15, 15], fov: 60 }} shadows>
          <ambientLight intensity={lightingMode === "day" ? 0.6 : 0.2} />
          <directionalLight
            position={[10, 20, 5]}
            intensity={lightingMode === "day" ? 0.8 : 0.3}
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
          />
          {lightingMode === "night" && <pointLight position={[0, 10, 0]} intensity={0.5} color="#ffd700" />}

          <OrbitControls makeDefault />
          <Grid args={[50, 50]} />

          {showEnvironment && <Environment preset="sunset" />}

          {/* Plot boundary */}
          <PlotBoundary width={floorPlan.plotBounds.width} depth={floorPlan.plotBounds.depth} />

          <FloorMesh floorPlan={floorPlan} />

          {floorPlan.floors.map((floor) => {
            const floorBaseHeight = floorPlan.floors
              .filter((f) => f.level < floor.level)
              .reduce((sum, f) => sum + f.height, 0)

            const isWallsVisible = wallVisibility[floor.level] !== false

            return (
              <group key={floor.id} position={[0, floorBaseHeight, 0]}>
                {isWallsVisible &&
                  floor.walls.map((wall) => (
                    <WallMesh
                      key={wall.id}
                      wall={{ ...wall, height: floor.height }}
                      isSelected={wall.id === selectedWallId && currentFloor === floor.level}
                      onClick={() => handleWallSelect(wall.id, floor.level)}
                    />
                  ))}
              </group>
            )
          })}

          {/* Simple flat roof */}
          {showRoof && <RoofMesh floorPlan={floorPlan} />}

          {currentFloor > 1 && (
            <group position={[0, 0, 0]}>
              {floorPlan.floors
                .filter((f) => f.level === 1)
                .map((floor) =>
                  floor.walls.map((wall) => (
                    <WallMesh
                      key={`ref-${wall.id}`}
                      wall={{ ...wall, height: floor.height }}
                      isSelected={false}
                      onClick={() => {}} // No interaction for reference walls
                      isFromLowerFloor={true}
                    />
                  )),
                )}
            </group>
          )}

          {/* Area indicator */}
          <Html position={[0, 8, 0]} center>
            <div className="bg-white/90 backdrop-blur-sm p-3 rounded-lg shadow-lg">
              <div className="text-sm font-medium">
                Floor {currentFloor} - Built Area: {totalBuiltArea.toFixed(1)} sqm
              </div>
              <div className={`text-xs ${isPlotValid ? "text-green-600" : "text-red-600"}`}>
                Plot: {currentPlotArea} / {maxPlotArea} sqm
              </div>
              {selectedWallId && (
                <div className="text-xs text-blue-600 mt-1">Wall selected - Click to add windows/doors</div>
              )}
            </div>
          </Html>
        </Canvas>

        {/* Enhanced view controls */}
        <div className="absolute top-4 left-4 flex flex-col gap-2">
          <div className="bg-white/90 backdrop-blur-sm p-2 rounded-lg shadow-lg">
            <div className="flex items-center gap-2 text-xs">
              <Eye className="w-3 h-3" />
              <span>View:</span>
            </div>
            <div className="flex gap-1 mt-1">
              <Button size="sm" variant={showRoof ? "default" : "outline"} onClick={() => setShowRoof(!showRoof)}>
                Roof
              </Button>
              {/* Removed beam toggle */}
              <Button
                size="sm"
                variant={showEnvironment ? "default" : "outline"}
                onClick={() => setShowEnvironment(!showEnvironment)}
              >
                Sky
              </Button>
            </div>
          </div>

          {/* Floor selector */}
          <div className="bg-white/90 backdrop-blur-sm p-2 rounded-lg shadow-lg">
            <div className="flex items-center gap-2 text-xs mb-1">
              <span>Floor:</span>
            </div>
            <div className="flex gap-1 mb-2">
              {floorPlan.floors.map((floor) => (
                <Button
                  key={floor.id}
                  size="sm"
                  variant={currentFloor === floor.level ? "default" : "outline"}
                  onClick={() => setCurrentFloor(floor.level)}
                >
                  {floor.level}
                </Button>
              ))}
              <Button size="sm" variant="outline" onClick={addFloor}>
                <Plus className="w-3 h-3" />
              </Button>
            </div>

            <div className="space-y-1">
              <div className="text-xs text-gray-600">Hide Walls:</div>
              {floorPlan.floors.map((floor) => (
                <div key={`visibility-${floor.id}`} className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={wallVisibility[floor.level] === false ? "default" : "outline"}
                    onClick={() => {
                      setWallVisibility((prev) => ({
                        ...prev,
                        [floor.level]: prev[floor.level] === false ? true : false,
                      }))
                    }}
                    className="text-xs px-2 py-1"
                  >
                    {wallVisibility[floor.level] === false ? "Show" : "Hide"} Floor {floor.level}
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Lighting controls */}
          <div className="bg-white/90 backdrop-blur-sm p-2 rounded-lg shadow-lg">
            <div className="flex items-center gap-2 text-xs">
              {lightingMode === "day" ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
              <span>Lighting:</span>
            </div>
            <div className="flex gap-1 mt-1">
              <Button
                size="sm"
                variant={lightingMode === "day" ? "default" : "outline"}
                onClick={() => setLightingMode("day")}
              >
                Day
              </Button>
              <Button
                size="sm"
                variant={lightingMode === "night" ? "default" : "outline"}
                onClick={() => setLightingMode("night")}
              >
                Night
              </Button>
            </div>
          </div>
        </div>

        {/* Plot validation warning */}
        {!isPlotValid && (
          <div className="absolute top-4 right-4 bg-red-500 text-white p-3 rounded-lg flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            <span>Plot exceeds 200 sqm limit!</span>
          </div>
        )}
      </div>

      {/* Enhanced Control Panel */}
      <div className="w-96 bg-gray-50 border-l overflow-auto">
        <div className="p-4">
          <h1 className="text-xl font-bold mb-4 flex items-center gap-2">
            <Home className="w-5 h-5" />
            House Builder Pro
          </h1>

          <Tabs defaultValue="design" className="w-full">
            <TabsList className="grid w-full grid-cols-4 text-xs">
              <TabsTrigger value="design">Design</TabsTrigger>
              <TabsTrigger value="validate">Check</TabsTrigger>
              <TabsTrigger value="estimate">Cost</TabsTrigger>
              <TabsTrigger value="project">Save</TabsTrigger>
            </TabsList>

            <TabsContent value="design" className="space-y-4">
              {/* Plot Settings */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Plot Dimensions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label className="text-xs">Width (m)</Label>
                    <Slider
                      value={[floorPlan.plotBounds.width]}
                      onValueChange={([value]) => handlePlotResize("width", value)}
                      max={20}
                      min={5}
                      step={0.5}
                      className="mt-1"
                    />
                    <div className="text-xs text-gray-500 mt-1">{floorPlan.plotBounds.width}m</div>
                  </div>
                  <div>
                    <Label className="text-xs">Depth (m)</Label>
                    <Slider
                      value={[floorPlan.plotBounds.depth]}
                      onValueChange={([value]) => handlePlotResize("depth", value)}
                      max={20}
                      min={5}
                      step={0.5}
                      className="mt-1"
                    />
                    <div className="text-xs text-gray-500 mt-1">{floorPlan.plotBounds.depth}m</div>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>Total Area:</span>
                    <Badge variant={isPlotValid ? "default" : "destructive"}>{currentPlotArea} sqm</Badge>
                  </div>
                </CardContent>
              </Card>

              {/* Enhanced Wall Settings with Color */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Wall Properties</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label className="text-xs">Height (m)</Label>
                    <Input
                      type="number"
                      value={wallHeight}
                      onChange={(e) => setWallHeight(Number(e.target.value))}
                      step={0.1}
                      min={2}
                      max={5}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Thickness (m)</Label>
                    <Input
                      type="number"
                      value={wallThickness}
                      onChange={(e) => setWallThickness(Number(e.target.value))}
                      step={0.01}
                      min={0.1}
                      max={0.3}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Material</Label>
                    <Select value={wallMaterial} onValueChange={setWallMaterial}>
                      <SelectTrigger className="mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="concrete">Concrete Block</SelectItem>
                        <SelectItem value="brick">Brick</SelectItem>
                        <SelectItem value="wood">Wood Frame</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Wall Color</Label>
                    <Input
                      type="color"
                      value={wallColor}
                      onChange={(e) => setWallColor(e.target.value)}
                      className="mt-1 h-8"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Roof Settings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label className="text-xs">Roof Color</Label>
                    <Input
                      type="color"
                      value={floorPlan.roofColor}
                      onChange={(e) => setFloorPlan((prev) => ({ ...prev, roofColor: e.target.value }))}
                      className="mt-1 h-8"
                    />
                  </div>
                  <div className="text-xs text-gray-500">Simple flat roof that sits directly on top of your walls</div>
                </CardContent>
              </Card>

              {selectedWall && (
                <Card className="border-blue-200 bg-blue-50">
                  <CardHeader>
                    <CardTitle className="text-sm text-blue-700 flex justify-between items-center">
                      Selected Wall - Floor {currentFloor}
                      <Button size="sm" variant="outline" onClick={() => setSelectedWallId(null)} className="text-xs">
                        Deselect
                      </Button>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex justify-between text-xs text-gray-600 mb-2">
                      <span>Length: {calculateDistance(selectedWall.start, selectedWall.end).toFixed(1)}m</span>
                      <span>Material: {selectedWall.material}</span>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => addWindow(selectedWall.id, currentFloor)} className="flex-1">
                        <Plus className="w-3 h-3 mr-1" />
                        Window
                      </Button>
                      <Button size="sm" onClick={() => addDoor(selectedWall.id, currentFloor)} className="flex-1">
                        <Plus className="w-3 h-3 mr-1" />
                        Door
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => deleteWall(selectedWall.id, currentFloor)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>

                    {/* Window customization with position slider */}
                    {selectedWall.windows.map((window, index) => (
                      <div key={window.id} className="border rounded p-2 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-medium">Window {index + 1}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFloorPlan((prev) => ({
                                ...prev,
                                floors: prev.floors.map((floor) =>
                                  floor.level === currentFloor
                                    ? {
                                        ...floor,
                                        walls: floor.walls.map((wall) =>
                                          wall.id === selectedWall.id
                                            ? { ...wall, windows: wall.windows.filter((w) => w.id !== window.id) }
                                            : wall,
                                        ),
                                      }
                                    : floor,
                                ),
                              }))
                            }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>

                        <div>
                          <Label className="text-xs flex items-center gap-1">
                            <Move className="w-3 h-3" />
                            Position along wall
                          </Label>
                          <Slider
                            value={[window.position]}
                            onValueChange={([value]) =>
                              updateWindowPosition(selectedWall.id, window.id, value, currentFloor)
                            }
                            min={0.1}
                            max={0.9}
                            step={0.05}
                            className="mt-1"
                          />
                          <div className="text-xs text-gray-500 mt-1">
                            {(window.position * 100).toFixed(0)}% along wall
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label className="text-xs">Width (m)</Label>
                            <Input
                              type="number"
                              value={window.width}
                              onChange={(e) => {
                                const newWidth = Number(e.target.value)
                                setFloorPlan((prev) => ({
                                  ...prev,
                                  floors: prev.floors.map((floor) =>
                                    floor.level === currentFloor
                                      ? {
                                          ...floor,
                                          walls: floor.walls.map((wall) =>
                                            wall.id === selectedWall.id
                                              ? {
                                                  ...wall,
                                                  windows: wall.windows.map((w) =>
                                                    w.id === window.id ? { ...w, width: newWidth } : w,
                                                  ),
                                                }
                                              : wall,
                                          ),
                                        }
                                      : floor,
                                  ),
                                }))
                              }}
                              step={0.1}
                              min={0.5}
                              max={3}
                              className="text-xs"
                            />
                          </div>
                          <div>
                            <Label className="text-xs">Height (m)</Label>
                            <Input
                              type="number"
                              value={window.height}
                              onChange={(e) => {
                                const newHeight = Number(e.target.value)
                                setFloorPlan((prev) => ({
                                  ...prev,
                                  floors: prev.floors.map((floor) =>
                                    floor.level === currentFloor
                                      ? {
                                          ...floor,
                                          walls: floor.walls.map((wall) =>
                                            wall.id === selectedWall.id
                                              ? {
                                                  ...wall,
                                                  windows: wall.windows.map((w) =>
                                                    w.id === window.id ? { ...w, height: newHeight } : w,
                                                  ),
                                                }
                                              : wall,
                                          ),
                                        }
                                      : floor,
                                  ),
                                }))
                              }}
                              step={0.1}
                              min={0.5}
                              max={2.5}
                              className="text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <Label className="text-xs">Style</Label>
                          <Select
                            value={window.style}
                            onValueChange={(value: any) => {
                              setFloorPlan((prev) => ({
                                ...prev,
                                floors: prev.floors.map((floor) =>
                                  floor.level === currentFloor
                                    ? {
                                        ...floor,
                                        walls: floor.walls.map((wall) =>
                                          wall.id === selectedWall.id
                                            ? {
                                                ...wall,
                                                windows: wall.windows.map((w) =>
                                                  w.id === window.id ? { ...w, style: value } : w,
                                                ),
                                              }
                                            : wall,
                                        ),
                                      }
                                    : floor,
                                ),
                              }))
                            }}
                          >
                            <SelectTrigger className="text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="rectangular">Rectangular</SelectItem>
                              <SelectItem value="arched">Arched</SelectItem>
                              <SelectItem value="bay">Bay</SelectItem>
                              <SelectItem value="sliding">Sliding</SelectItem>
                              <SelectItem value="casement">Casement</SelectItem>
                              <SelectItem value="awning">Awning</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Frame Color</Label>
                          <Input
                            type="color"
                            value={window.color}
                            onChange={(e) => {
                              setFloorPlan((prev) => ({
                                ...prev,
                                floors: prev.floors.map((floor) =>
                                  floor.level === currentFloor
                                    ? {
                                        ...floor,
                                        walls: floor.walls.map((wall) =>
                                          wall.id === selectedWall.id
                                            ? {
                                                ...wall,
                                                windows: wall.windows.map((w) =>
                                                  w.id === window.id ? { ...w, color: e.target.value } : w,
                                                ),
                                              }
                                            : wall,
                                        ),
                                      }
                                    : floor,
                                ),
                              }))
                            }}
                            className="h-6 text-xs"
                          />
                        </div>
                      </div>
                    ))}

                    {/* Door customization with position slider */}
                    {selectedWall.doors.map((door, index) => (
                      <div key={door.id} className="border rounded p-2 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-medium">Door {index + 1}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFloorPlan((prev) => ({
                                ...prev,
                                floors: prev.floors.map((floor) =>
                                  floor.level === currentFloor
                                    ? {
                                        ...floor,
                                        walls: floor.walls.map((wall) =>
                                          wall.id === selectedWall.id
                                            ? { ...wall, doors: wall.doors.filter((d) => d.id !== door.id) }
                                            : wall,
                                        ),
                                      }
                                    : floor,
                                ),
                              }))
                            }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>

                        <div>
                          <Label className="text-xs flex items-center gap-1">
                            <Move className="w-3 h-3" />
                            Position along wall
                          </Label>
                          <Slider
                            value={[door.position]}
                            onValueChange={([value]) =>
                              updateDoorPosition(selectedWall.id, door.id, value, currentFloor)
                            }
                            min={0.1}
                            max={0.9}
                            step={0.05}
                            className="mt-1"
                          />
                          <div className="text-xs text-gray-500 mt-1">
                            {(door.position * 100).toFixed(0)}% along wall
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label className="text-xs">Width (m)</Label>
                            <Input
                              type="number"
                              value={door.width}
                              onChange={(e) => {
                                const newWidth = Number(e.target.value)
                                setFloorPlan((prev) => ({
                                  ...prev,
                                  floors: prev.floors.map((floor) =>
                                    floor.level === currentFloor
                                      ? {
                                          ...floor,
                                          walls: floor.walls.map((wall) =>
                                            wall.id === selectedWall.id
                                              ? {
                                                  ...wall,
                                                  doors: wall.doors.map((d) =>
                                                    d.id === door.id ? { ...d, width: newWidth } : d,
                                                  ),
                                                }
                                              : wall,
                                          ),
                                        }
                                      : floor,
                                  ),
                                }))
                              }}
                              step={0.1}
                              min={0.6}
                              max={2.5}
                              className="text-xs"
                            />
                          </div>
                          <div>
                            <Label className="text-xs">Height (m)</Label>
                            <Input
                              type="number"
                              value={door.height}
                              onChange={(e) => {
                                const newHeight = Number(e.target.value)
                                setFloorPlan((prev) => ({
                                  ...prev,
                                  floors: prev.floors.map((floor) =>
                                    floor.level === currentFloor
                                      ? {
                                          ...floor,
                                          walls: floor.walls.map((wall) =>
                                            wall.id === selectedWall.id
                                              ? {
                                                  ...wall,
                                                  doors: wall.doors.map((d) =>
                                                    d.id === door.id ? { ...d, height: newHeight } : d,
                                                  ),
                                                }
                                              : wall,
                                          ),
                                        }
                                      : floor,
                                  ),
                                }))
                              }}
                              step={0.1}
                              min={1.8}
                              max={2.5}
                              className="text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <Label className="text-xs">Style</Label>
                          <Select
                            value={door.style}
                            onValueChange={(value: any) => {
                              setFloorPlan((prev) => ({
                                ...prev,
                                floors: prev.floors.map((floor) =>
                                  floor.level === currentFloor
                                    ? {
                                        ...floor,
                                        walls: floor.walls.map((wall) =>
                                          wall.id === selectedWall.id
                                            ? {
                                                ...wall,
                                                doors: wall.doors.map((d) =>
                                                  d.id === door.id ? { ...d, style: value } : d,
                                                ),
                                              }
                                            : wall,
                                        ),
                                      }
                                    : floor,
                                ),
                              }))
                            }}
                          >
                            <SelectTrigger className="text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="single">Single</SelectItem>
                              <SelectItem value="double">Double</SelectItem>
                              <SelectItem value="sliding">Sliding</SelectItem>
                              <SelectItem value="french">French</SelectItem>
                              <SelectItem value="bifold">Bifold</SelectItem>
                              <SelectItem value="pocket">Pocket</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Door Color</Label>
                          <Input
                            type="color"
                            value={door.color}
                            onChange={(e) => {
                              setFloorPlan((prev) => ({
                                ...prev,
                                floors: prev.floors.map((floor) =>
                                  floor.level === currentFloor
                                    ? {
                                        ...floor,
                                        walls: floor.walls.map((wall) =>
                                          wall.id === selectedWall.id
                                            ? {
                                                ...wall,
                                                doors: wall.doors.map((d) =>
                                                  d.id === door.id ? { ...d, color: e.target.value } : d,
                                                ),
                                              }
                                            : wall,
                                        ),
                                      }
                                    : floor,
                                ),
                              }))
                            }}
                            className="h-6 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {!selectedWall && (
                <Card className="border-gray-200">
                  <CardContent className="pt-6">
                    <div className="text-center text-gray-500 text-sm">
                      Click on a wall in the 3D view to select it and add windows or doors
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* FloorPlanDesigner component - needs to be adapted for multi-floor */}
              <FloorPlanDesigner
                walls={currentFloorData?.walls || []} // Only show walls for the current floor
                plotBounds={floorPlan.plotBounds}
                onWallsChange={(newWalls) => {
                  setFloorPlan((prev) => ({
                    ...prev,
                    floors: prev.floors.map((floor) =>
                      floor.level === currentFloor ? { ...floor, walls: newWalls } : floor,
                    ),
                  }))
                }}
                selectedWallId={selectedWallId}
                onWallSelect={(id) => handleWallSelect(id, currentFloor)}
                wallHeight={wallHeight}
                wallThickness={wallThickness}
                wallMaterial={wallMaterial}
              />

              <Card className="border-gray-200">
                <CardHeader>
                  <CardTitle className="text-sm">Quick Actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {selectedWallId && (
                    <Button size="sm" variant="outline" onClick={() => setSelectedWallId(null)} className="w-full">
                      Deselect Wall
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFloorPlan((prev) => ({
                        ...prev,
                        floors: prev.floors.map((floor) =>
                          floor.level === currentFloor ? { ...floor, walls: [] } : floor,
                        ),
                      }))
                      setSelectedWallId(null)
                    }}
                    className="w-full"
                  >
                    Clear All Walls
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* <TabsContent value="structure" className="space-y-4"> ... </TabsContent> */}

            {/* Validate tab */}
            <TabsContent value="validate" className="space-y-4">
              <PlotValidator
                plotBounds={floorPlan.plotBounds}
                walls={floorPlan.walls} // This might need to be adjusted to consider walls from all floors
                // rooms={floorPlan.rooms} // Rooms are removed
                maxPlotArea={maxPlotArea}
              />
            </TabsContent>

            {/* Estimate tab */}
            <TabsContent value="estimate" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Calculator className="w-4 h-4" />
                    Cost Estimation
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Button onClick={() => setEstimate(calculateEstimate())} className="w-full mb-4">
                    Calculate Estimate
                  </Button>

                  {estimate && (
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between">
                        <span>Concrete ({estimate.concrete.volume.toFixed(1)} m³):</span>
                        <span>₱{estimate.concrete.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Steel ({estimate.steel.weight.toFixed(0)} kg):</span>
                        <span>₱{estimate.steel.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Blocks ({estimate.blocks.count} pcs):</span>
                        <span>₱{estimate.blocks.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Roofing ({estimate.roofing.area.toFixed(1)} m²):</span>
                        <span>₱{estimate.roofing.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Windows ({estimate.windows.count}):</span>
                        <span>₱{estimate.windows.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Doors ({estimate.doors.count}):</span>
                        <span>₱{estimate.doors.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Beams ({estimate.beams.count.toFixed(1)} m):</span> {/* Displaying length for beams */}
                        <span>₱{estimate.beams.cost.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Labor:</span>
                        <span>₱{estimate.labor.cost.toLocaleString()}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between font-bold">
                        <span>Total:</span>
                        <span>₱{estimate.total.toLocaleString()}</span>
                      </div>
                      <div className="text-xs text-gray-500 mt-2">
                        Cost per sqm: ₱{(estimate.total / Math.max(totalBuiltArea, 1)).toLocaleString()}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="project" className="space-y-4">
              <ProjectManager floorPlan={floorPlan} onFloorPlanChange={setFloorPlan} estimate={estimate} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
