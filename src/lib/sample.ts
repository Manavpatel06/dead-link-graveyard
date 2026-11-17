/**
 * Built-in sample document for the "Try the sample" empty-state action.
 *
 * Contains at least 5 links spanning multiple domains:
 *   - 2+ known-dead URLs (geocities, angelfire)
 *   - 2 alive URLs (example.com, wikipedia)
 *   - 1 URL that is dead but well-archived (deleted Wikipedia article)
 *
 * Uses Markdown to exercise all three extraction paths:
 *   named links, autolinks, and bare URLs.
 */
export const SAMPLE_DOCUMENT = `# My Old Bookmarks

Here are some links I saved back in the day.

## Still around

- The placeholder page: [Example Domain](https://example.com)
- The free encyclopedia: [Wikipedia](https://en.wikipedia.org/wiki/Main_Page)

## Gone but maybe not forgotten

This personal page on GeoCities was great:
[Silicon Valley Heights 1234](http://www.geocities.com/SiliconValley/Heights/1234/)

An old Angelfire site I used to visit:
<http://www.angelfire.com/music/hitsong/index.html>

A tutorial that vanished from the web:
https://www.fortunecity.com/boozers/firkin/476/tutorial.html

## Once hosted here, now lost

The original Space Jam website (famously preserved):
[Space Jam 1996](https://www.spacejam.com/1996/)
`;

export const SAMPLE_FORMAT = 'markdown' as const;
