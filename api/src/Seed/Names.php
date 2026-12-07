<?php

declare(strict_types=1);

namespace KitaPlus\Seed;

/**
 * Fictitious German names and places for the synthetic demo data.
 */
final class Names
{
    public const GIRLS = ['Emma', 'Mia', 'Hannah', 'Emilia', 'Sofia', 'Lina', 'Mila', 'Ella', 'Clara', 'Lea', 'Marie', 'Leni', 'Frieda', 'Ida', 'Lotta', 'Mathilda', 'Paula', 'Greta', 'Luisa', 'Anna', 'Johanna', 'Charlotte', 'Romy', 'Nele', 'Amelie', 'Lia', 'Theresa', 'Helena', 'Pia', 'Zoe', 'Ronja', 'Elif', 'Aylin', 'Mira', 'Juna', 'Malia', 'Ylvi', 'Merle', 'Alma', 'Smilla'];
    public const BOYS = ['Noah', 'Leon', 'Paul', 'Ben', 'Finn', 'Elias', 'Henry', 'Felix', 'Emil', 'Luis', 'Theo', 'Jonas', 'Anton', 'Matteo', 'Oskar', 'Karl', 'Leo', 'Jakob', 'Moritz', 'Liam', 'Mats', 'Lukas', 'Julian', 'Milan', 'Ole', 'Hannes', 'Fritz', 'Levi', 'Mattis', 'Tom', 'Yusuf', 'Emir', 'Can', 'Niklas', 'Bruno', 'Johann', 'Vincent', 'Max', 'Linus', 'Malte'];
    public const MOTHERS = ['Julia', 'Katharina', 'Sarah', 'Laura', 'Anna', 'Lisa', 'Christina', 'Stefanie', 'Sandra', 'Nina', 'Jennifer', 'Vanessa', 'Melanie', 'Sabrina', 'Carina', 'Jana', 'Kerstin', 'Miriam', 'Franziska', 'Svenja', 'Theresa', 'Annika', 'Lena', 'Ayşe', 'Fatma', 'Elena', 'Natalia', 'Johanna', 'Ines', 'Verena'];
    public const FATHERS = ['Thomas', 'Michael', 'Andreas', 'Stefan', 'Christian', 'Daniel', 'Sebastian', 'Tobias', 'Jan', 'Florian', 'Markus', 'Alexander', 'Philipp', 'Matthias', 'Dennis', 'Kevin', 'Benjamin', 'David', 'Simon', 'Martin', 'Patrick', 'Tim', 'Mehmet', 'Murat', 'Marco', 'Lars', 'Sven', 'Robert', 'Jens', 'Fabian'];
    public const LAST = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Schwarz', 'Zimmermann', 'Braun', 'Krüger', 'Hofmann', 'Hartmann', 'Lange', 'Schmitt', 'Werner', 'Schmitz', 'Krause', 'Meier', 'Lehmann', 'Schmid', 'Schulze', 'Maier', 'Köhler', 'Herrmann', 'König', 'Walter', 'Mayer', 'Huber', 'Kaiser', 'Fuchs', 'Peters', 'Lang', 'Scholz', 'Möller', 'Weiß', 'Jung', 'Hahn', 'Schubert', 'Vogel', 'Friedrich', 'Keller', 'Günther', 'Frank', 'Berger', 'Winkler', 'Roth', 'Beck', 'Lorenz', 'Baumann', 'Franke', 'Albrecht', 'Schuster', 'Simon', 'Ludwig', 'Böhm', 'Winter', 'Kraus', 'Martin', 'Schumacher', 'Krämer', 'Vogt', 'Stein', 'Jäger', 'Otto', 'Sommer', 'Groß', 'Seidel', 'Heinrich', 'Brandt', 'Haas', 'Yılmaz', 'Kaya', 'Demir', 'Nowak', 'Kowalski', 'Rossi', 'Petrović', 'Ivanova'];
    public const STAFF_FIRST = ['Sabine', 'Petra', 'Andrea', 'Claudia', 'Monika', 'Birgit', 'Susanne', 'Heike', 'Nicole', 'Tanja', 'Silke', 'Anja', 'Katrin', 'Daniela', 'Simone', 'Marina', 'Jasmin', 'Lea', 'Marlene', 'Jonas', 'Kai', 'Tobias', 'Ole', 'Meike', 'Britta', 'Ilka', 'Doris', 'Gabi', 'Mareike', 'Esra'];

    /** @var array<int, array{0: string, 1: string, 2: list<string>}> facility index => [zip, city, streets] */
    public const PLACES = [
        0 => ['50823', 'Köln', ['Venloer Straße', 'Subbelrather Straße', 'Leostraße', 'Körnerstraße', 'Ottostraße', 'Lindenbornstraße', 'Gutenbergstraße', 'Simrockstraße', 'Klarastraße', 'Fridolinstraße']],
        1 => ['53111', 'Bonn', ['Kölnstraße', 'Heerstraße', 'Breite Straße', 'Maxstraße', 'Dorotheenstraße', 'Wolfstraße', 'Vorgebirgsstraße', 'Ellerstraße', 'Bornheimer Straße', 'Paulstraße']],
        2 => ['51373', 'Leverkusen', ['Wiesdorfer Platz', 'Hauptstraße', 'Kölner Straße', 'Dhünnberg', 'Lichstraße', 'Bismarckstraße', 'Rathenaustraße', 'Carl-Leverkus-Straße', 'Moskauer Straße', 'Breidenbachstraße']],
    ];
}
