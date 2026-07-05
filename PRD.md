# AlloyFlow — Product Requirements Document (PRD)

## 1. Overview
AlloyFlow is an open-source, graph-first visual builder for Grafana Alloy pipelines.
Users can drag-and-drop components, connect them, and generate valid Alloy (River) configuration.

## 2. Goals
- Visual pipeline builder
- Generate valid Alloy config
- Minimal setup (frontend-only)
- OSS friendly

## 3. Non-Goals (MVP)
- No backend services
- No AI features
- No real-time simulation

## 4. Users
- DevOps Engineers
- SREs
- Beginners learning Alloy

## 5. Core Features
- Drag-and-drop nodes (React Flow)
- Config panel (React Hook Form)
- Live config generation
- Basic validation

## 6. Tech Stack
- React + TypeScript
- React Flow
- Zustand
- Tailwind CSS
- React Hook Form

## 7. Architecture
UI → Graph State → Generator → Alloy Config

## 8. Data Model
nodes[] and edges[] graph structure

## 9. Generator
Convert graph → Alloy River config

## 10. Validation
- Required fields
- Connection validation

## 11. OSS Strategy
- Node definitions extensible
- Templates via community

## 12. Roadmap
Phase 1: MVP
Phase 2: Import + templates
Phase 3: AI + simulation
