fun main() {
    val line = readlnOrNull() ?: ""
    val count = line.count { it.lowercaseChar() in "aeiou" }
    println(count)
}
