using System;

class Program
{
    static void Main()
    {
        int n = int.Parse(Console.ReadLine().Trim());
        long result = 1;
        for (int i = 2; i <= n; i++) result *= i;
        Console.WriteLine(result);
    }
}
