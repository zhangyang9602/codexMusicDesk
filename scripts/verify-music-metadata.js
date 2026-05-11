async function main() {
  const musicMetadata = await import('music-metadata')

  if (typeof musicMetadata.parseFile !== 'function') {
    throw new Error('music-metadata loaded, but parseFile is not available')
  }

  console.log('music-metadata parseFile is available')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
