/**
 * Latin letters with a diacritic that Unicode doesn't decompose into a base
 * letter and combining marks (e.g. "ł", unlike "ś"), mapped to their base
 * letters. These are the letters named "LATIN ... LETTER <base> WITH ..." in
 * Unicode 17.0.0, whose canonical decomposition is themselves.
 */
const undecomposed_letters = "ØøĐđĦħĿŀŁłŦŧƀƁƂƃƇƈƊƋƌƑƒƓƗƘƙƚƝƞƟƤƥƫƬƭƮƲƳƴƵƶǤǥȠȡȤȥȴȵȶȺȻȼȽȾȿɀɃɆɇɈɉɋɌɍɎɏɓɕɖɗɠɦɨɫɬɭɱɲɳɼɽɾʂʈʋʐʑʝʠᵬᵭᵮᵯᵰᵱᵲᵳᵴᵵᵶᵽᶀᶁᶂᶃᶄᶅᶆᶇᶈᶉᶊᶌᶍᶎᶏᶑᶒᶖᶙẚỾỿ"
const undecomposed_bases = "OoDdHhLlLlTtbBBbCcDDdFfGIKklNnOPptTtTVYyZzGgNdZzlntACcLTszBEeJjqRrYybcddghilllmnnrrrstvzzjqbdfmnprrstzpbdfgklmnprsvxzadeiuaYy"

let undecomposed: Map<string, string> | null = null

function base_of(char: string): string {
  if (undecomposed == null) {
    undecomposed = new Map()
    for (let i = 0, n = undecomposed_letters.length; i < n; i++) {
      undecomposed.set(undecomposed_letters[i], undecomposed_bases[i])
    }
  }
  return undecomposed.get(char) ?? char
}

/**
 * Removes diacritics from `text`, e.g. turns "Łódź" into "Lodz". This removes
 * combining marks (after a canonical decomposition) and maps Latin letters with
 * diacritics that don't decompose to their base letters. Other characters,
 * including ligatures like "æ" and "ß", are kept as they are.
 */
export function strip_diacritics(text: string): string {
  if (/^[\x00-\x7f]*$/.test(text)) {
    return text
  }
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\x00-\x7f]/g, base_of)
}
