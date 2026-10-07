import { SparklesIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import anthropic from '../../assets/model-providers/anthropic.svg?url'
import deepseek from '../../assets/model-providers/deepseek.svg?url'
import google from '../../assets/model-providers/google.svg?url'
import meta from '../../assets/model-providers/meta.svg?url'
import moonshot from '../../assets/model-providers/moonshot.svg?url'
import nvidia from '../../assets/model-providers/nvidia.svg?url'
import openai from '../../assets/model-providers/openai.svg?url'
import phala from '../../assets/model-providers/phala.svg?url'
import qwen from '../../assets/model-providers/qwen.svg?url'
import zai from '../../assets/model-providers/zai.svg?url'

const providerLogos = new Map([
  ['anthropic', anthropic],
  ['deepseek', deepseek],
  ['google', google],
  ['meta', meta],
  ['meta-llama', meta],
  ['moonshotai', moonshot],
  ['nvidia', nvidia],
  ['openai', openai],
  ['phala', phala],
  ['qwen', qwen],
  ['z-ai', zai],
  ['zai-org', zai],
])

export default function ModelProviderIcon({ modelId }: { modelId: string }) {
  const logo = providerLogos.get(modelId.split('/')[0].toLowerCase())

  return (
    <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
      {logo ? (
        <span
          className="block h-[18px] w-[18px] bg-current"
          style={{
            maskImage: `url("${logo}")`,
            maskSize: 'contain',
            maskPosition: 'center',
            maskRepeat: 'no-repeat',
            WebkitMaskImage: `url("${logo}")`,
            WebkitMaskSize: 'contain',
            WebkitMaskPosition: 'center',
            WebkitMaskRepeat: 'no-repeat',
          }}
        />
      ) : (
        <HugeiconsIcon icon={SparklesIcon} size={17} strokeWidth={1.8} />
      )}
    </span>
  )
}
