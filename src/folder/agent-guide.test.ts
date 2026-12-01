import { describe, expect, it } from 'vitest'
import { AGENT_RULES } from '@/agent/instructions'
import { bundledSkillFiles, loadSkills } from '@/agent/skills'
import { TOOL_NAMES } from '@/agent/tool-definitions'
import { createDiagram } from '@/model/defaults'
import { DIAGRAM_SCHEMA_URL } from '@/persistence/schema-address'
import { fileGuideText, guideText, schemaText, toolsText } from './agent-guide'

describe('agent guide', () => {
  it('lists every tool with its input as JSON Schema', () => {
    const tools = JSON.parse(toolsText()) as { name: string; input: { type: string } }[]
    expect(tools.map((tool) => tool.name)).toEqual(TOOL_NAMES)
    for (const tool of tools) expect(tool.input.type).toBe('object')
  })

  it('gives the diagram format as JSON Schema', () => {
    const schema = JSON.parse(schemaText()) as { properties: Record<string, unknown> }
    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining(['$schema', 'id', 'name', 'version', 'nodes', 'edges', 'flows']),
    )
  })

  it('gives a guide for direct changes with the rules, an example file and the format', () => {
    const example = createDiagram('Example')
    const guide = fileGuideText(example, true)
    expect(guide).toContain(AGENT_RULES)
    const [, exampleJson, schemaJson] = guide.split('```json\n').map((part) => part.split('\n```')[0]!)
    expect(JSON.parse(exampleJson!)).toMatchObject({ $schema: DIAGRAM_SCHEMA_URL, name: 'Example' })
    expect(guide).toContain(`"$schema": "${DIAGRAM_SCHEMA_URL}"`)
    expect(JSON.parse(schemaJson!)).toEqual(JSON.parse(schemaText()))
  })

  it('tells the agent to ask for a new pick after a new file only where the tab cannot see new files', () => {
    const example = createDiagram('Example')
    expect(fileGuideText(example, true)).not.toContain('tell the user')
    expect(fileGuideText(example, false)).toContain('When you add a file, tell the user to do that.')
  })

  it('names each tool and the file of each skill', () => {
    const skills = loadSkills(bundledSkillFiles())
    const guide = guideText(skills)
    expect(skills.length).toBeGreaterThan(0)
    for (const name of TOOL_NAMES) expect(guide).toContain(`\`${name}\``)
    for (const skill of skills) expect(guide).toContain(`.diagrams/skills/${skill.name}/SKILL.md`)
  })
})
